// The browser fetch service: one small HTTP server in front of a headless Chromium.
//
// Shops that answer a datacenter IP with a Cloudflare check (Jumia, Carrefour,
// Pricena, Kanbkam, Labeb, EGPrices, Qarinto, ElBasket, أرخص فين) are read here
// instead. The scraper keeps its own HTML parsers; this service only returns the
// page a real browser would have seen, so nothing about parsing lives here.
//
// POST /fetch { url, waitMs, scroll, waitFor } -> { status, html, finalUrl }
// GET  /health                                 -> { ok: true }
//
// Images, fonts and media are never downloaded: the parsers read markup, and
// blocking them is most of the difference between a 2-second and a 15-second page.

import { createServer } from 'node:http'
import { chromium } from 'playwright'

const PORT = Number(process.env.PORT ?? 8080)
const MAX_CONCURRENT = Number(process.env.BROWSER_MAX_CONCURRENT ?? 3)
const PAGE_TIMEOUT_MS = Number(process.env.BROWSER_PAGE_TIMEOUT_MS ?? 45000)
const USER_AGENT =
  process.env.BROWSER_USER_AGENT ??
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

const BLOCKED_TYPES = new Set(['image', 'media', 'font'])
const BLOCKED_HOST =
  /(google-analytics|googletagmanager|doubleclick|facebook\.net|hotjar|clarity\.ms|sentry\.io|newrelic)/i

let browserPromise = null
const launch = () => {
  if (!browserPromise) {
    browserPromise = chromium
      .launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] })
      .then((b) => {
        b.on('disconnected', () => {
          browserPromise = null
        })
        return b
      })
      .catch((e) => {
        browserPromise = null
        throw e
      })
  }
  return browserPromise
}

let inFlight = 0
const queue = []
const withSlot = (fn) =>
  new Promise((resolve, reject) => {
    const run = () => {
      inFlight++
      fn()
        .then(resolve, reject)
        .finally(() => {
          inFlight--
          const next = queue.shift()
          if (next) next()
        })
    }
    if (inFlight < MAX_CONCURRENT) run()
    else queue.push(run)
  })

async function fetchPage({ url, waitMs = 2000, scroll = false, waitFor = null }) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url))
    throw new Error('url must be an absolute http(s) URL')
  const browser = await launch()
  const context = await browser.newContext({
    userAgent: USER_AGENT,
    locale: 'en-EG',
    timezoneId: 'Africa/Cairo',
    viewport: { width: 1366, height: 900 },
    extraHTTPHeaders: { 'Accept-Language': 'en-EG,en;q=0.9,ar;q=0.8' },
  })
  try {
    await context.route('**/*', (route) => {
      const type = route.request().resourceType()
      if (BLOCKED_TYPES.has(type) || BLOCKED_HOST.test(route.request().url())) return route.abort()
      return route.continue()
    })
    const page = await context.newPage()
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT_MS })
    if (waitFor) await page.waitForSelector(waitFor, { timeout: 15000 }).catch(() => {})
    if (scroll) {
      // One pass to the bottom and back: shops that append results on scroll render them here.
      await page
        .evaluate(async () => {
          const step = window.innerHeight
          for (let y = 0; y < document.body.scrollHeight; y += step) {
            window.scrollTo(0, y)
            await new Promise((r) => setTimeout(r, 250))
          }
          window.scrollTo(0, 0)
        })
        .catch(() => {})
    }
    if (waitMs) await page.waitForTimeout(waitMs)
    const html = await page.content()
    return { status: response ? response.status() : 0, html, finalUrl: page.url() }
  } finally {
    await context.close().catch(() => {})
  }
}

const server = createServer((req, res) => {
  const send = (code, body) => {
    const text = JSON.stringify(body)
    res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) })
    res.end(text)
  }
  if (req.method === 'GET' && req.url === '/health') {
    return launch().then(
      () => send(200, { ok: true }),
      (e) => send(503, { ok: false, error: String(e?.message ?? e) }),
    )
  }
  if (req.method !== 'POST' || req.url !== '/fetch') return send(404, { error: 'POST /fetch or GET /health' })
  let raw = ''
  req.on('data', (c) => {
    raw += c
    if (raw.length > 1_000_000) req.destroy()
  })
  req.on('end', () => {
    let body
    try {
      body = JSON.parse(raw || '{}')
    } catch {
      return send(400, { error: 'body must be JSON' })
    }
    withSlot(() => fetchPage(body)).then(
      (out) => send(200, out),
      (e) => send(200, { error: String(e?.message ?? e).slice(0, 400) }),
    )
  })
})

server.listen(PORT, () => console.log(`browser-fetch listening on ${PORT}`))

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close()
    const b = browserPromise
    browserPromise = null
    Promise.resolve(b)
      .then((x) => x?.close())
      .catch(() => {})
      .finally(() => process.exit(0))
  })
}
