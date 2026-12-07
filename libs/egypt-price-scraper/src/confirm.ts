/**
 * Confirm a price against the product's own page.
 *
 * A number that appears somewhere in a shop's HTML is not a price: it can be a
 * related product, a crossed-out "was" price, a monthly instalment, a delivery
 * fee. A search page's price is not a price either, because the shop rounds,
 * hides or regionalises it there. So a price counts only when the page states it
 * as the price of *this* product, in the block the shop publishes for exactly
 * that purpose: the page's schema.org Product offer, or its product price meta.
 *
 * Anything else is `null`, and a null price is reported as unconfirmed rather
 * than shown as a number.
 */

import type { ListingStock, ShopIo } from './types.js'
import { emptyOffer, readOffer, type Offer } from './offers.js'

/** What a product page states about itself. Every field may be absent. */
export interface ProductPage {
  /** The product's own price in the page's price block, or null when the page states none. */
  price: number | null
  currency: string | null
  /** The product's name as the page states it, for checking it is the same product. */
  name: string | null
  stock: ListingStock
  /** Which block the price came from: the page's Product offer, its price meta, or Amazon's buy box. */
  via: 'json-ld' | 'meta' | 'amazon-buy-box' | null
  /**
   * The offer around the price: the struck price, the discount and when it ends. Kept
   * with the read because it is the only thing on a page that can say the read is old.
   */
  offer: Offer
}

const EMPTY: ProductPage = { price: null, currency: null, name: null, stock: null, via: null, offer: emptyOffer() }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/**
 * Arabic-Indic and Persian digits, and the Arabic decimal separator, as ASCII.
 * Egyptian shops publish prices as ١٢٣٫٥٠ often enough that stripping non-digits
 * would read those pages as having no price at all.
 */
export function asciiDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, '.')
    .replace(/\u066c/g, '')
}

/** A finite positive number from a JSON-LD value ("256", 256, "256.00", "٢٥٦"), or null. */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null
  if (typeof v !== 'string') return null
  const cleaned = asciiDigits(v).replace(/[^\d.]/g, '')
  if (!cleaned) return null
  const n = Number(cleaned)
  return Number.isFinite(n) && n > 0 ? n : null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

/** Every application/ld+json block on the page, parsed. A broken block is skipped, not fatal. */
export function ldJsonBlocks(html: string): unknown[] {
  const out: unknown[] = []
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (const m of html.matchAll(re)) {
    try {
      out.push(JSON.parse(m[1].trim()))
    } catch {
      // A shop with one malformed block still has others worth reading.
    }
  }
  return out
}

const isProduct = (t: unknown) => t === 'Product' || (Array.isArray(t) && t.includes('Product'))

/** Every schema.org Product node on the page, nested ones included. */
export function ldProducts(blocks: unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const walk = (node: unknown, depth: number) => {
    if (depth > 8) return
    if (Array.isArray(node)) {
      for (const n of node) walk(n, depth + 1)
      return
    }
    if (!isObj(node)) return
    if (isProduct(node['@type'])) out.push(node)
    for (const v of Object.values(node)) if (isObj(v) || Array.isArray(v)) walk(v, depth + 1)
  }
  for (const b of blocks) walk(b, 0)
  return out
}

function offerPrice(offers: unknown): { price: number; currency: string | null } | null {
  for (const o of Array.isArray(offers) ? offers : [offers]) {
    if (!isObj(o)) continue
    for (const key of ['price', 'lowPrice']) {
      const n = num(o[key])
      if (n != null) return { price: n, currency: str(o.priceCurrency) }
    }
    const spec = o.priceSpecification
    if (isObj(spec)) {
      const n = num(spec.price)
      if (n != null) return { price: n, currency: str(spec.priceCurrency) ?? str(o.priceCurrency) }
    }
  }
  return null
}

const STOCK: Record<string, ListingStock> = {
  instock: 'in_stock',
  onlineonly: 'in_stock',
  limitedavailability: 'in_stock',
  outofstock: 'out_of_stock',
  soldout: 'out_of_stock',
  discontinued: 'out_of_stock',
  backorder: 'out_of_stock',
  preorder: 'out_of_stock',
}

function offerStock(offers: unknown): ListingStock {
  for (const o of Array.isArray(offers) ? offers : [offers]) {
    if (!isObj(o)) continue
    const a = str(o.availability)
    if (!a) continue
    const key =
      a
        .split('/')
        .pop()
        ?.toLowerCase()
        .replace(/[^a-z]/g, '') ?? ''
    const s = STOCK[key]
    if (s) return s
  }
  return null
}

/** The price meta tags shops publish for crawlers: product/og price, or an itemprop price. */
function metaPrice(html: string): { price: number; currency: string | null } | null {
  const re =
    /<meta[^>]+(?:property|itemprop|name)=["'](?:product:price:amount|og:price:amount|price|product:sale_price:amount)["'][^>]*>/gi
  for (const m of html.matchAll(re)) {
    const content = /content=["']([^"']+)["']/i.exec(m[0])?.[1]
    const n = num(content)
    if (n != null) {
      const cur = /(?:product|og):price:currency["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ?? null
      return { price: n, currency: cur }
    }
  }
  return null
}

/**
 * Amazon publishes no Product offer and no price meta, so its price block is the
 * buy box: the first amount inside corePriceDisplay, which is the price the page
 * asks you to pay for the item it is showing. Other a-offscreen amounts on the
 * page are list prices, coupons and "buy together" items, which is why the block
 * is read first and nothing outside it counts.
 */
export function amazonBuyBox(html: string): {
  price: number | null
  name: string | null
  stock: ListingStock
} {
  const name =
    /<span[^>]+id="productTitle"[^>]*>([\s\S]*?)<\/span>/i
      .exec(html)?.[1]
      ?.replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim() ?? null
  const at = html.search(/id="corePrice(?:Display_desktop|_desktop)?_feature_div"|id="corePriceDisplay/)
  const block = at >= 0 ? html.slice(at, at + 6000) : ''
  const shown =
    /class="a-offscreen"[^>]*>\s*(?:EGP|E£|ج\.م)?\s*([\d,]+\.?\d*)/i.exec(block)?.[1] ??
    /"priceAmount":\s*([\d.]+)/.exec(block)?.[1]
  const price = num(shown)
  const avail =
    /id="availability"[^>]*>([\s\S]{0,300}?)<\/div>/i
      .exec(html)?.[1]
      ?.replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() ?? ''
  const stock: ListingStock = /unavailable|out of stock|currently unavailable/i.test(avail)
    ? 'out_of_stock'
    : /in stock|only \d+ left/i.test(avail)
      ? 'in_stock'
      : null
  return { price: price == null ? null : Math.round(price * 100) / 100, name, stock }
}

/** Read the product's own price, name and stock off a product page's markup. */
export function productFromHtml(html: string): ProductPage {
  const products = ldProducts(ldJsonBlocks(html))
  for (const p of products) {
    const hit = offerPrice(p.offers)
    if (hit) {
      return {
        price: Math.round(hit.price * 100) / 100,
        currency: hit.currency,
        name: str(p.name),
        stock: offerStock(p.offers),
        via: 'json-ld',
        offer: readOffer(html, Math.round(hit.price * 100) / 100),
      }
    }
  }
  const meta = metaPrice(html)
  if (meta) {
    const name = products.map((p) => str(p.name)).find(Boolean) ?? null
    return {
      price: Math.round(meta.price * 100) / 100,
      currency: meta.currency,
      name,
      stock: null,
      via: 'meta',
      offer: readOffer(html, Math.round(meta.price * 100) / 100),
    }
  }
  // Amazon publishes neither, so its price block is the buy box.
  if (/id="productTitle"/.test(html) || /corePrice/i.test(html)) {
    const amz = amazonBuyBox(html)
    if (amz.price != null) {
      return {
        price: amz.price,
        currency: 'EGP',
        name: amz.name,
        stock: amz.stock,
        via: 'amazon-buy-box',
        offer: readOffer(html, amz.price),
      }
    }
    if (amz.name) return { ...EMPTY, name: amz.name, stock: amz.stock, offer: readOffer(html) }
  }
  return { ...EMPTY, name: products.map((p) => str(p.name)).find(Boolean) ?? null, offer: readOffer(html) }
}

/** A price read off a product page, and whether it is the price we were told to expect. */
export interface Confirmation extends ProductPage {
  url: string
  /** The price the search page gave, or null when there was none. */
  expected: number | null
  /** True only when the page states a price and it is the expected one (to the piastre). */
  matches: boolean
  /** Why there is no confirmation, in words for the report. */
  why: string
}

/**
 * Fetch a product page and confirm its price.
 *
 * `expected` is what the search page said. A page that states no price of its
 * own, or a different price, is not a confirmation: the shop's page wins and the
 * caller must use the page's number, not the search page's.
 */
export async function confirmProductPage(
  url: string,
  expected: number | null,
  io: ShopIo,
): Promise<Confirmation> {
  const html = await io.fetchText(url, 2)
  const page = productFromHtml(html)
  const matches = page.price != null && expected != null && Math.abs(page.price - expected) < 0.02
  const why =
    page.price == null
      ? 'the page states no price of its own'
      : expected == null
        ? 'the page states a price'
        : matches
          ? 'page price matches the search page'
          : `the page states ${page.price}, not the ${expected} the search page showed`
  return { ...page, url, expected, matches, why }
}
