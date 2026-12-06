import { BlockedError, HttpError, isCloudflareChallenge, sleep } from './net.js'
import type { ShopIo } from './types.js'

/**
 * The browser path. Several Egyptian shops (Jumia, Carrefour, Pricena, Kanbkam,
 * Labeb, EGPrices, Qarinto, ElBasket, أرخص فين) answer a datacenter IP with a
 * Cloudflare check and nothing else, so their pages are read in a real browser
 * through a small HTTP service (tools/browser-fetch).
 *
 * Nothing here runs unless a shop declares `needsBrowser` and its direct read was
 * refused, or a caller asks for the browser explicitly: a shop that does not need
 * it never pays for it.
 */

/** Where the browser fetch service listens, or null when this deployment has none. */
export const browserServiceUrl = (): string | null => {
  const url = process.env.BROWSER_FETCH_URL?.trim()
  return url ? url.replace(/\/+$/, '') : null
}

export const browserConfigured = () => browserServiceUrl() !== null

/** This deployment has no browser service, so a shop that needs one cannot be read. */
export class BrowserUnavailable extends Error {
  constructor(why = 'BROWSER_FETCH_URL is not set') {
    super(`no browser available (${why})`)
    this.name = 'BrowserUnavailable'
  }
}

export interface BrowserFetchOptions {
  /** Let the page settle after load, for shops that render prices client-side. */
  waitMs?: number
  /** Scroll to the bottom once, for shops that append results on scroll. */
  scroll?: boolean
  /** Whole-request time box, browser start-up included. */
  timeoutMs?: number
  /** Wait for this selector before reading the page. */
  waitFor?: string
}

interface BrowserResponse {
  status?: number
  html?: string
  finalUrl?: string
  error?: string
}

/** Read one page's HTML through the browser service. */
export async function browserText(url: string, o: BrowserFetchOptions = {}): Promise<string> {
  const base = browserServiceUrl()
  if (!base) throw new BrowserUnavailable()
  const timeoutMs = o.timeoutMs ?? 60_000
  let res: Response
  try {
    res = await fetch(`${base}/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, waitMs: o.waitMs ?? 2000, scroll: o.scroll ?? false, waitFor: o.waitFor ?? null }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    throw new BrowserUnavailable(`${base} did not answer (${String((e as Error)?.message ?? e).slice(0, 120)})`)
  }
  if (!res.ok) throw new BrowserUnavailable(`${base} answered ${res.status}`)
  const body = (await res.json().catch(() => ({}))) as BrowserResponse
  if (body.error) throw new Error(`browser could not open ${new URL(url).host}: ${String(body.error).slice(0, 160)}`)
  const html = body.html ?? ''
  const status = body.status ?? 0
  if (status === 403 || status === 429) throw new BlockedError(new URL(url).host, `answered ${status} even in a browser`)
  if (isCloudflareChallenge(html)) throw new BlockedError(new URL(url).host, 'showed a Cloudflare check even in a browser')
  if (status >= 400) throw new HttpError(new URL(url).host, status)
  if (!html) throw new Error(`browser returned an empty page for ${url}`)
  return html
}

/** The network seam for a shop read in a browser: same interface, browser transport. */
export const browserIo: ShopIo = {
  async fetchText(url: string, tries = 1): Promise<string> {
    let last: unknown = null
    for (let i = 0; i < Math.max(1, tries); i++) {
      if (i) await sleep(1200 * i + Math.random() * 800)
      try {
        return await browserText(url)
      } catch (e) {
        last = e
        // A refusal in a real browser will not improve by asking again; a service
        // that was still starting up will.
        if (e instanceof BlockedError) break
      }
    }
    throw last
  },
}

/** The browser seam when this deployment has one, otherwise `fallback`. */
export const browserIoOr = (fallback: ShopIo): ShopIo => (browserConfigured() ? browserIo : fallback)
