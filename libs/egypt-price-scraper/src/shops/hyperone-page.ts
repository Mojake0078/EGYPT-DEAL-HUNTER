/**
 * Read a HyperOne product page as the browser draws it.
 *
 * HyperOne's price is not in the HTML the server sends: the page is a Nuxt app that
 * paints the price client-side. So a plain fetch of a product page has no price in it,
 * and the shop's GraphQL is the usual way to get one. But the GraphQL is not the page,
 * and on 2026-12-07 the difference was measured on six products:
 *
 *   price:    6 of 6 matched the rendered page, struck price and all.
 *   stock:    5 of 6. The sixth, Domty Plus Istanbolly 500g, the API called IN_STOCK
 *             while the page said "Sold Out" and offered "Notify me when Available".
 *
 * Earlier, Ariel 8kg was wrong in both: the API said 449.95 IN_STOCK, the page said
 * 666.95 Sold Out. So the honest rule is not "the API lies" - it is that the API's price
 * is usually right and not guaranteed, and its stock field is not evidence at all.
 *
 * Two traps sit on the page itself, both measured rather than imagined:
 *
 * 1. A read that arrives before the price paints finds the price element empty and the
 *    struck price filled. The only number on the page is then the "was" price: 57.5 for
 *    a product that sells for 49.95. Reading early does not return nothing, it returns
 *    the wrong number.
 * 2. The struck price is always on the page beside the live one, so a reader that takes
 *    the first price it sees - or any number in the block - reports the old price for
 *    every discounted product, forever.
 *
 * Hence: the price must come from the page's own price element, that element must not be
 * struck through, the page must not show two different live prices, and the number must
 * not be the struck one. Anything else is null and says why.
 */
import type { ListingStock } from '../types.js'

export interface HyperonePageRead {
  /** The price the page states for this product, or null when the page did not state one. */
  price: number | null
  /** The struck-through "was" price, when the page shows one. Never a selling price. */
  wasPrice: number | null
  stock: ListingStock
  /** Which part of the page the price came from. */
  via: 'price block' | null
  /** Why there is no price, when there is none: what the page showed instead. */
  why: string | null
}

/** Text of an HTML fragment, tags and entities gone, whitespace collapsed. */
const text = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()

/** A money value from a fragment ("49 . 95", "15,699.00", "٢٥٦٫٥٠"), or null. */
export function money(fragment: string): number | null {
  const cleaned = text(fragment)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\u066b/g, '.')
    .replace(/\s+/g, '')
    .replace(/,/g, '')
  const m = /^\d+(?:\.\d+)?$/.exec(cleaned)
  if (!m) return null
  const n = Number(cleaned)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** The page's live price block: <div class="currency ..."><p ...>49.95</p></div>. */
const PRICE_BLOCK = /<div[^>]*\bcurrency\b[^>]*>\s*<p([^>]*)>([\s\S]*?)<\/p>/g
/** A struck-through price anywhere in the block. */
const STRUCK = /<span[^>]*class="[^"]*line-through[^"]*"[^>]*>([\s\S]*?)<\/span>/g
/** The page's availability line, which carries the alert styling. */
const ALERT = /<span[^>]*class="[^"]*text-text-alert[^"]*"[^>]*>([\s\S]*?)<\/span>/g

/** What the page says about availability. Anything it does not say is null, never in_stock. */
export function hyperonePageStock(html: string): ListingStock {
  const alerts = [...html.matchAll(ALERT)].map((m) => text(m[1]).toLowerCase())
  if (alerts.some((a) => /sold out|out of stock|unavailable|غير متوفر/.test(a))) return 'out_of_stock'
  const page = text(html).toLowerCase()
  if (/notify me when available/.test(page)) return 'out_of_stock'
  if (/sold out|out of stock/.test(page)) return 'out_of_stock'
  if (/add to cart/.test(page)) return 'in_stock'
  return null
}

/**
 * Read a rendered HyperOne product page. A price is returned only when the page states
 * one for this product: from its price element, not struck through, and not one of two
 * different live prices.
 */
export function readHyperonePage(html: string): HyperonePageRead {
  const wasPrice = [...html.matchAll(STRUCK)].map((m) => money(m[1])).find((n): n is number => n != null) ?? null
  const stock = hyperonePageStock(html)

  const blocks: { struck: boolean; value: number | null }[] = []
  for (const m of html.matchAll(PRICE_BLOCK)) {
    blocks.push({ struck: /line-through/.test(m[1]), value: money(m[2]) })
  }

  if (!blocks.length) return { price: null, wasPrice, stock, via: null, why: 'the page has no price block' }

  // An empty price block with a filled struck price is a page that has not painted its
  // price yet. Reading it as anything other than "no price" is how 57.5 gets reported.
  const live = blocks.filter((b) => !b.struck && b.value != null).map((b) => b.value!)
  if (!live.length) {
    return { price: null, wasPrice, stock, via: null, why: 'the price block was empty when the page was read' }
  }
  const distinct = [...new Set(live)]
  if (distinct.length > 1) {
    return {
      price: null,
      wasPrice,
      stock,
      via: null,
      why: `the page showed ${distinct.length} different live prices (${distinct.join(', ')})`,
    }
  }
  // The struck price is never the answer: a live price equal to it is a page showing no
  // discount, and the number is then the same either way.
  return { price: distinct[0], wasPrice, stock, via: 'price block', why: null }
}

export type HyperoneStatus = 'VERIFIED' | 'UNAVAILABLE' | 'API ONLY'

export interface HyperoneRow {
  price: number | null
  stock: ListingStock
  status: HyperoneStatus
  /** What the page and the API said differently, in one line. Null when they agreed. */
  disagreement: string | null
  /** Why the row is not VERIFIED, when it is not. */
  why: string | null
}

/**
 * One row from the two readings: the shop's API and the page as a browser drew it.
 *
 * The page wins where it speaks - it is what a shopper is charged, and it is the thing
 * the API was caught contradicting. The API's stock is never taken over the page's: a
 * product the page says is sold out is not for sale, whatever the API's stock_status says.
 *
 * Three outcomes, and they mean different things:
 *   VERIFIED    the page stated the price and the product is on sale.
 *   UNAVAILABLE the page stated the price and the product is not for sale. The price is
 *               real - it is not "unverified" - but it cannot be compared with anything,
 *               because nobody can buy it at that number today.
 *   API ONLY    the page did not state a price, so the number is the API's alone.
 */
export function hyperoneRow(
  api: { price: number | null; stock: ListingStock },
  page: HyperonePageRead | null,
): HyperoneRow {
  const stock = page?.stock ?? api.stock
  if (page?.price == null) {
    return {
      price: api.price,
      stock,
      status: 'API ONLY',
      disagreement: null,
      why: page?.why ?? 'the page was not read',
    }
  }
  const notes: string[] = []
  if (api.price != null && Math.abs(api.price - page.price) > 0.005) {
    notes.push(`page ${page.price} vs API ${api.price}`)
  }
  if (page.stock && api.stock && page.stock !== api.stock) {
    notes.push(`page says ${page.stock}, API says ${api.stock}`)
  }
  return {
    price: page.price,
    stock,
    status: stock === 'out_of_stock' ? 'UNAVAILABLE' : 'VERIFIED',
    disagreement: notes.length ? notes.join('; ') : null,
    why: null,
  }
}
