import type { Listing, ListingStock } from './types.js'

/** Three-state availability, as the product reports it. */
export type StockStatus = 'in_stock' | 'out_of_stock' | 'unknown'

/**
 * Availability phrases that describe the product itself. Deliberately small:
 * a sales count ("400+ bought in past month"), a delivery date or a shipping
 * line is not a stock signal, and an unfamiliar label stays unknown.
 */
const OUT_OF_STOCK =
  /^(out of stock|currently unavailable|temporarily out of stock|unavailable|sold out|no featured offers available)$/
const IN_STOCK =
  /^(in stock|available|available now|available from these sellers|add to cart|only \d+ left(?: in stock)?(?: - order soon\.?)?)$/

/** Read an availability note. Anything ambiguous is `unknown`, never `in_stock`. */
export function stockFromText(sold: string | null | undefined): StockStatus {
  const value = sold?.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!value) return 'unknown'
  if (OUT_OF_STOCK.test(value)) return 'out_of_stock'
  if (IN_STOCK.test(value)) return 'in_stock'
  return 'unknown'
}

/**
 * The stock status of a listing: what the shop's own page said about availability,
 * else its availability note, else unknown. Sales counts never resolve to in_stock.
 */
export function stockStatusOf(listing: Pick<Listing, 'sold'> & { stock?: ListingStock }): StockStatus {
  return listing.stock ?? stockFromText(listing.sold)
}
