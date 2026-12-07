import { test } from 'node:test'
import assert from 'node:assert/strict'
import { browserText, browserIo, browserConfigured, BrowserUnavailable } from '../src/browser.js'
import { BlockedError, HttpError } from '../src/net.js'
import { searchShop } from '../src/search.js'
import { SHOPS } from '../src/shops/index.js'
import type { ShopIo } from '../src/types.js'

const realFetch = globalThis.fetch
const restore = () => { globalThis.fetch = realFetch; delete process.env.BROWSER_FETCH_URL }
const service = (answer: { status?: number; html?: string; error?: string } | Error) => {
  const seen: string[] = []
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    seen.push(String(url))
    if (answer instanceof Error) throw answer
    const body = JSON.parse(String(init.body ?? '{}'))
    seen.push(body.url)
    return new Response(JSON.stringify({ status: 200, finalUrl: body.url, html: '<html></html>', ...answer }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  return seen
}

test('browser: with no service configured, a page cannot be read and says so', async () => {
  delete process.env.BROWSER_FETCH_URL
  assert.equal(browserConfigured(), false)
  await assert.rejects(() => browserText('https://www.jumia.com.eg/catalog/?q=ariel'), BrowserUnavailable)
})

test('browser: a configured service is asked for the page and its HTML comes back', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080/'
  const seen = service({ html: '<html><body>EGP 479.00</body></html>' })
  const html = await browserText('https://www.jumia.com.eg/catalog/?q=ariel', { waitMs: 500 })
  assert.match(html, /EGP 479\.00/)
  assert.equal(seen[0], 'http://browser-fetch:8080/fetch')
  assert.equal(seen[1], 'https://www.jumia.com.eg/catalog/?q=ariel')
  restore()
})

test('browser: a shop that refuses the browser too is blocked, not failed', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080'
  service({ status: 403, html: '<html>Forbidden</html>' })
  await assert.rejects(() => browserText('https://www.jumia.com.eg/catalog/?q=ariel'), BlockedError)
  service({ status: 200, html: '<html><title>Just a moment...</title></html>' })
  await assert.rejects(() => browserText('https://www.jumia.com.eg/catalog/?q=ariel'), BlockedError)
  restore()
})

test('browser: the service being down is reported as no browser, not as a shop failure', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080'
  service(Object.assign(new Error('fetch failed'), { name: 'TypeError' }))
  await assert.rejects(() => browserText('https://www.jumia.com.eg/catalog/?q=ariel'), BrowserUnavailable)
  restore()
})

test('browser: a shop marked needsBrowser is read again in a browser only after a refusal', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080'
  const jumia = SHOPS.find(s => s.id === 'jumia')!
  assert.equal(jumia.needsBrowser, true)
  const seen = service({ html: '<article class="prd"><a href="/ariel-8kg.html" class="core"></a><h3 class="name">Ariel 8kg</h3><div class="prc">EGP 479.00</div></article>' })
  const direct: ShopIo = { fetchText: async () => { throw new BlockedError('Jumia') } }
  const ls = await searchShop('jumia', 'Ariel 8kg', { io: direct })
  assert.equal(ls.length, 1)
  assert.equal(ls[0].price, 479)
  assert.ok(seen.some(u => u.includes('browser-fetch:8080/fetch')))
  restore()
})

test('browser: a shop without needsBrowser is never sent to the browser', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080'
  const seen = service({ html: '<html></html>' })
  const direct: ShopIo = { fetchText: async () => { throw new BlockedError('Metro') } }
  await assert.rejects(() => searchShop('metro', 'ariel', { io: direct }), BlockedError)
  assert.equal(seen.length, 0)
  restore()
})

test('browser: a non-blocking HTTP error is not retried in a browser', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080'
  const seen = service({ html: '<html></html>' })
  const direct: ShopIo = { fetchText: async () => { throw new HttpError('www.jumia.com.eg', 500) } }
  await assert.rejects(() => searchShop('jumia', 'ariel', { io: direct }), HttpError)
  assert.equal(seen.length, 0)
  restore()
})

test('browser: the browser seam retries once on a plain error but not on a refusal', async () => {
  process.env.BROWSER_FETCH_URL = 'http://browser-fetch:8080'
  let calls = 0
  globalThis.fetch = (async () => {
    calls++
    if (calls === 1) throw new Error('temporary')
    return new Response(JSON.stringify({ status: 200, html: '<html>ok</html>' }), { status: 200 })
  }) as typeof fetch
  assert.equal(await browserIo.fetchText('https://example.com/x', 2), '<html>ok</html>')
  assert.equal(calls, 2)
  restore()
})
