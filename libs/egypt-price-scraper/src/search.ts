import { SHOPS, shopById } from './shops/index.js'
import { BlockedError, blockAware, defaultIo } from './net.js'
import { browserIo, browserConfigured, BrowserUnavailable } from './browser.js'
import { pricenaSearchUrl, parsePricenaSearch, parsePricenaOffers } from './pricena.js'
import { titleMatches, sameModel, latinQuery, filterListings } from './matching.js'
import type { Listing, ShopIo, SourceOutcome } from './types.js'

export interface SearchOptions {
  /** Registry ids to search (default: every shop). */
  shops?: string[]
  /** Time box per shop, in ms (default 25 000). */
  timeoutMs?: number
  /** How many shops are read at once (default 6). */
  concurrency?: number
  /** Use eg.pricena.com for shops that can't be read directly and as a fallback (default true). */
  pricena?: boolean
  /**
   * Which titles are the product. Default: `titleMatches(title, query)` (every
   * query word, no accessories or dearer variants). `false` keeps every listing.
   */
  match?: ((title: string) => boolean) | false
  /** A price you were quoted: listings far from it (×0.3 … ×3) are dropped as other products. */
  refPrice?: number | null
  /** Network seam (tests, proxies, caching). */
  io?: ShopIo
}

export interface SearchResult {
  query: string
  /** Matching listings, cheapest first (unpriced last). */
  listings: Listing[]
  /** One row per searched shop, plus shops Pricena relayed that aren't in the registry. */
  sources: SourceOutcome[]
}

const DEFAULT_TIMEOUT = 25_000
/** Pricena product pages read per search. */
const MAX_PRICENA_PAGES = 4

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const t = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`timed out after ${ms} ms`)), ms) })
  return Promise.race([p, t]).finally(() => clearTimeout(timer))
}

/** Run tasks with at most `n` in flight. */
async function pool<T>(tasks: (() => Promise<T>)[], n: number): Promise<T[]> {
  const out: T[] = new Array(tasks.length)
  let next = 0
  const worker = async () => { while (next < tasks.length) { const i = next++; out[i] = await tasks[i]() } }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, tasks.length)) }, worker))
  return out
}

const ioWithModel = (io: ShopIo): ShopIo => ({ sameModel, ...io })

/**
 * One shop's raw search results (unfiltered, in the shop's own order).
 * Throws when the shop can't be reached (a BlockedError when it refuses this IP),
 * or when the shop has no direct reader (Pricena-only shops).
 */
export async function searchShop(id: string, query: string, opts: { io?: ShopIo; timeoutMs?: number } = {}): Promise<Listing[]> {
  const shop = shopById(id)
  if (!shop) throw new Error(`Unknown shop "${id}" (known: ${SHOPS.map(s => s.id).join(', ')})`)
  if (!shop.search) throw new Error(`${shop.name} has no direct reader (Pricena only)`)
  // Shops index Latin titles; an Arabic query goes to them in the words they use
  // ("اريال 8 كجم" → "ariel 8 kg"), while the original query still decides what matches.
  const shopQuery = latinQuery(query) ?? query
  const io = ioWithModel(opts.io ?? defaultIo)
  const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT
  const ask = async (q: string, seam: typeof io) => withTimeout(shop.search!(q, seam), timeout)
  let ls: Listing[]
  try {
    ls = await ask(shopQuery, io)
  } catch (e) {
    // The shop refused this IP. A shop that declares `needsBrowser` is read again in
    // a real browser; the browser service is never started for a shop that does not.
    if (!(e instanceof BlockedError) || !shop.needsBrowser) throw e
    try {
      ls = await withTimeout(shop.search(shopQuery, browserIo), Math.max(timeout, 90_000))
    } catch (be) {
      // No browser in this deployment: the shop is still refusing this IP, and the
      // report should say that rather than blaming the shop for a missing service.
      if (be instanceof BrowserUnavailable) throw new BlockedError(shop.name, 'refuses this IP and no browser is available')
      throw be
    }
  }
  // Some shops answer a brand ("ariel") and nothing for the full query ("Ariel 8kg").
  // Ask again with the first word and let the title matcher keep the product.
  const words = shopQuery.trim().split(/\s+/)
  if (!ls.length && words.length > 1 && words[0].length >= 3) {
    const more = await ask(words[0], io).catch(() => [] as Listing[])
    if (more.length) ls = more
  }
  return ls.map(l => ({ ...l, storeSearchUrl: l.storeSearchUrl ?? shop.searchUrl(shopQuery), via: 'direct' as const }))
}

/** Offers for a query from Pricena's product pages (best-matching products only). */
export async function searchPricena(query: string, opts: { io?: ShopIo; match?: (title: string) => boolean } = {}): Promise<Listing[]> {
  const io = opts.io ?? defaultIo
  const match = opts.match ?? ((t: string) => titleMatches(t, query))
  const products = parsePricenaSearch(await io.fetchText(pricenaSearchUrl(query), 2)).filter(p => match(p.name)).slice(0, MAX_PRICENA_PAGES)
  const pages = await Promise.all(products.map(p =>
    io.fetchText(p.url, 2).then(h => parsePricenaOffers(h, p.url, query, SHOPS)).catch(() => [] as Listing[])))
  return pages.flat()
}

type Outcome = { ok: true; listings: Listing[] } | { ok: false; error: unknown }
const settle = (p: Promise<Listing[]>): Promise<Outcome> => p.then(listings => ({ ok: true as const, listings }), error => ({ ok: false as const, error }))
const errText = (e: unknown) => String((e as any)?.message ?? e).slice(0, 200)

/**
 * Search every shop (or `opts.shops`) for a product. Shops read directly
 * win over Pricena's copies of their offers, which only fill in for shops
 * that can't be read or found nothing.
 */
export async function searchAll(query: string, opts: SearchOptions = {}): Promise<SearchResult> {
  const io = ioWithModel(opts.io ?? defaultIo)
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT
  if (opts.shops) for (const id of opts.shops) if (!shopById(id)) throw new Error(`Unknown shop "${id}"`)
  const usePricena = opts.pricena !== false
  // Without Pricena, shops that are only read through it can't be searched at all.
  const selected = (opts.shops ? SHOPS.filter(s => opts.shops!.includes(s.id)) : SHOPS).filter(s => usePricena || s.search)
  const match = opts.match === false ? () => true : opts.match ?? ((t: string) => titleMatches(t, query))
  const direct = selected.filter(s => s.search)

  const tasks: (() => Promise<Outcome>)[] = direct.map(s => () => settle(searchShop(s.id, query, { io, timeoutMs })))
  // Pricena sits behind Cloudflare: when it refuses this IP that is a block, not a defect.
  // With a browser service configured it is read there, since Cloudflare never answers a datacenter IP.
  if (usePricena)
    tasks.push(() => settle(blockAware('Pricena', withTimeout(searchPricena(query, { io: browserConfigured() ? browserIo : io, match }), Math.max(timeoutMs, browserConfigured() ? 90_000 : 0)))))
  const results = await pool(tasks, opts.concurrency ?? 6)
  const pricena: Outcome | null = usePricena ? results.pop()! : null

  const byShop = new Map(direct.map((s, i) => [s.id, results[i]]))
  const rawDirect = direct.flatMap(s => { const r = byShop.get(s.id)!; return r.ok ? r.listings : [] })
  const refPrice = opts.refPrice ?? null
  const directMatched = filterListings(rawDirect, query, refPrice, match)
  // Pricena fills in for a shop whose own search had no matching listing.
  const hadDirect = new Set(directMatched.map(l => l.source))
  const wanted = (source: string) => !opts.shops || opts.shops.includes(source)
  const fromPricena = pricena?.ok ? pricena.listings.filter(l => !hadDirect.has(l.source) && wanted(l.source)) : []

  // Pricena's offers come from product pages whose names already matched; their
  // per-shop titles ("AirPods Pro 2nd Generation") may not, so they skip the title check.
  const listings = filterListings([...directMatched, ...fromPricena], query, refPrice, () => true)
    .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))

  const sources: SourceOutcome[] = selected.map(s => {
    const mine = listings.filter(l => l.source === s.id)
    const directMine = directMatched.filter(l => l.source === s.id)
    const fallbackMine = fromPricena.filter(l => l.source === s.id)
    const r = byShop.get(s.id)
    const directStatus: SourceOutcome['directStatus'] = !r
      ? undefined
      : !r.ok
        ? r.error instanceof BlockedError ? 'blocked' : 'failed'
        : directMine.length ? 'found' : 'none'
    const fallbackStatus: SourceOutcome['fallbackStatus'] = !usePricena
      ? undefined
      : !pricena
        ? undefined
        : !pricena.ok
          ? pricena.error instanceof BlockedError
            ? 'blocked'
            : 'failed'
          : fallbackMine.length ? 'found' : 'none'
    const via = mine.some(l => l.via !== 'pricena') ? 'direct' : 'pricena'
    if (mine.length) {
      return {
        source: s.id, store: s.name, status: 'found', via, count: mine.length,
        directStatus, fallbackStatus,
        ...(r && !r.ok ? { error: errText(r.error) } : {}),
      }
    }
    if (r && !r.ok) {
      const status = directStatus!
      return { source: s.id, store: s.name, status, via: 'direct', count: 0, directStatus, fallbackStatus, error: errText(r.error) }
    }
    if (!r) {
      // Pricena-only shop.
      if (pricena && !pricena.ok)
        return {
          source: s.id, store: s.name, status: pricena.error instanceof BlockedError ? 'blocked' : 'failed',
          via: 'pricena', count: 0, fallbackStatus, error: errText(pricena.error),
        }
      return { source: s.id, store: s.name, status: 'none', via: 'pricena', count: 0, fallbackStatus }
    }
    return { source: s.id, store: s.name, status: 'none', via: 'direct', count: 0, directStatus, fallbackStatus }
  })
  // Shops Pricena relayed that aren't in the registry.
  for (const l of listings) {
    if (sources.some(o => o.source === l.source)) continue
    sources.push({ source: l.source, store: l.store, status: 'found', via: 'pricena', count: listings.filter(x => x.source === l.source).length })
  }
  return { query, listings, sources }
}
