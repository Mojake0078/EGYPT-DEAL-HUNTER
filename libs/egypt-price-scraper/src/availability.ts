/**
 * What state a shop says its stock is in.
 *
 * A boolean was not enough. "Out of stock" and "discontinued" mean the number is
 * not a price; "pre-order" and "back-order" mean it is a price you cannot pay
 * today; "low stock" is a warning about tomorrow, not today. PriceBuddy models
 * these as states and it is right to: a shopper acts differently on each.
 *
 * The shop parsers keep returning the narrow in_stock / out_of_stock they can
 * actually read from markup; this module widens that into the full set as the
 * sources start to distinguish them.
 */

import type { ListingStock } from './types.js'

export type Availability =
  | 'in_stock'
  | 'low_stock'
  | 'pre_order'
  | 'back_order'
  | 'special_order'
  | 'out_of_stock'
  | 'discontinued'
  | 'unknown'

/** States in which the price on the page cannot be paid today. */
const NOT_BUYABLE = new Set<Availability>([
  'out_of_stock',
  'discontinued',
  'pre_order',
  'back_order',
  'special_order',
])

export const isBuyableNow = (a: Availability) => !NOT_BUYABLE.has(a)

/** Why the price cannot be paid today, in words a shopper reads. */
export function notBuyableReason(a: Availability): string {
  switch (a) {
    case 'out_of_stock':
      return 'the page says out of stock'
    case 'discontinued':
      return 'the shop has discontinued it'
    case 'pre_order':
      return 'it is a pre-order, so nobody has it yet'
    case 'back_order':
      return 'it is on back-order, so it ships later or not at all'
    case 'special_order':
      return 'it is a special order, not stock on the shelf'
    default:
      return 'it cannot be bought right now'
  }
}

/** Widen what a parser can read into the full set. Unknown markup is unknown, never available. */
export function toAvailability(stock: ListingStock | Availability | null | undefined): Availability {
  if (!stock) return 'unknown'
  return stock as Availability
}

/** Read a shop's own words for its stock state. Used where the page says more than in/out. */
export function availabilityFromText(text: string | null | undefined): Availability {
  if (!text) return 'unknown'
  const t = text.toLowerCase()
  if (/discontinued|no longer available|تم إيقاف/.test(t)) return 'discontinued'
  if (/pre[ -]?order|احجز/.test(t)) return 'pre_order'
  if (/back[ -]?order/.test(t)) return 'back_order'
  if (/special order/.test(t)) return 'special_order'
  if (/out of stock|sold out|currently unavailable|غير متوفر|نفذت/.test(t)) return 'out_of_stock'
  if (/only \d+ left|low stock|آخر \d+/.test(t)) return 'low_stock'
  if (/in stock|add to cart|أضف إلى السلة/.test(t)) return 'in_stock'
  return 'unknown'
}
