import type { ShopResultMessage, StockStatusMessage } from '@price-watch/contracts'
import { toPiastres, type ShopCatalog } from './shop-catalog'

/**
 * The subset of the local `egypt-price-scraper` library this sidecar uses.
 * The library's `sold` field is not a reliable stock boolean: it may contain sales counts or be null.
 */
interface ScraperListing {
  source: string
  title: string
  url: string
  price: number | null
  sold: string | null
  /** Availability read from the shop's own markup by the scraper library. */
  stock?: 'in_stock' | 'out_of_stock' | null
  /** Present in the scraper library; distinguishes a shop's own page from Pricena relays. */
  via?: 'direct' | 'pricena'
}

interface ScraperSourceOutcome {
  source: string
  status: 'found' | 'none' | 'failed' | 'blocked'
  error?: string
}

export interface ScraperLibrary {
  searchAll(
    query: string,
    options: { shops?: string[]; timeoutMs?: number; concurrency?: number },
  ): Promise<{ listings: ScraperListing[]; sources: ScraperSourceOutcome[] }>
}

/** Only these stores are enabled in phase one. The vendored library keeps its other adapters for later phases. */
export const PHASE_ONE_SHOPS = ['amazon', 'jumia', 'noon'] as const

const STATUS: Record<ScraperSourceOutcome['status'], ShopResultMessage['status']> = {
  found: 'SHOP_STATUS_FOUND',
  none: 'SHOP_STATUS_NONE',
  failed: 'SHOP_STATUS_FAILED',
  blocked: 'SHOP_STATUS_BLOCKED',
}

/**
 * Be deliberately conservative. Only explicit, unambiguous stock phrases are accepted.
 * Sales counts, nulls, unfamiliar text and ambiguous labels remain UNKNOWN.
 */
export function classifyStock(sold: string | null): StockStatusMessage {
  const value = sold?.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!value) return 'STOCK_STATUS_UNKNOWN'
  if (
    /^(out of stock|currently unavailable|temporarily out of stock|unavailable|sold out|no featured offers available)$/.test(
      value,
    )
  )
    return 'STOCK_STATUS_OUT_OF_STOCK'
  if (
    /^(in stock|available|available now|available from these sellers|add to cart|only \d+ left(?: in stock)?(?: - order soon\.?)?)$/.test(
      value,
    )
  )
    return 'STOCK_STATUS_IN_STOCK'
  return 'STOCK_STATUS_UNKNOWN'
}

/**
 * A listing's stock status: the availability the shop's own markup states, else its
 * availability note. The library's `sold` field also carries sales counts, so it can
 * never turn a listing in stock on its own.
 */
export function classifyListing(listing: ScraperListing): StockStatusMessage {
  if (listing.stock === 'in_stock') return 'STOCK_STATUS_IN_STOCK'
  if (listing.stock === 'out_of_stock') return 'STOCK_STATUS_OUT_OF_STOCK'
  return classifyStock(listing.sold)
}

/** Loads the vendored ESM library with a real dynamic import under node16 module resolution. */
export async function loadScraperLibrary(
  specifier = '../../../../libs/egypt-price-scraper/dist/index.js',
): Promise<ScraperLibrary> {
  const mod = (await import(specifier)) as ScraperLibrary
  if (typeof mod.searchAll !== 'function') throw new Error(`${specifier} does not export searchAll`)
  return mod
}

export interface LiveCatalogOptions {
  /** Time box per shop in ms. */
  shopTimeoutMs: number
  /** Shops read at once within one search. */
  shopConcurrency: number
}

/** Real searches through the local egypt-price-scraper library. Reports every searched shop, including failures. */
export class LiveCatalog implements ShopCatalog {
  readonly mode = 'live' as const

  constructor(
    private readonly library: ScraperLibrary,
    private readonly options: LiveCatalogOptions,
  ) {}

  async *search(query: string, shops: string[]): AsyncIterable<ShopResultMessage> {
    // Do not let an old watch or an API caller accidentally activate stores outside phase one.
    const selectedShops = PHASE_ONE_SHOPS.filter((shop) => shops.length === 0 || shops.includes(shop))
    const result = await this.library.searchAll(query, {
      shops: [...selectedShops],
      timeoutMs: this.options.shopTimeoutMs,
      concurrency: this.options.shopConcurrency,
    })
    for (const outcome of result.sources) {
      const offers = result.listings
        .filter((l) => l.source === outcome.source && l.price !== null && l.price > 0)
        .map((l) => {
          // Each phase-one parser reads availability from the shop's own markup (a buy
          // box, a buyable flag, an out-of-stock card). Pricena relays carry no markup
          // we trust, so they stay UNKNOWN unless their note is an explicit phrase.
          const stockStatus = classifyListing(l)
          return {
            shop: l.source,
            title: l.title,
            pricePiastres: toPiastres(l.price ?? 0),
            url: l.url,
            stockStatus,
            inStock: stockStatus === 'STOCK_STATUS_IN_STOCK',
          }
        })
      yield { shop: outcome.source, status: STATUS[outcome.status], offers, error: outcome.error ?? '' }
    }
  }
}
