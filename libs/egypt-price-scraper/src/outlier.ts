/**
 * Why a price does not belong in a comparison.
 *
 * Three different things look like "a cheap price at a shop" and each lies to a
 * shopper in its own way:
 *
 * - a marketplace seller asking 3x what the shop itself charges. The shop did not
 *   set that price, and the shopper is buying from a stranger with their own
 *   delivery and returns.
 * - a different pack: six litres for the price of one, or 5 kg where the row says
 *   8 kg. The number is real and the comparison is meaningless.
 * - a bundle: the television plus a wall mount, the console plus a game. You pay
 *   for the extra, so the price is not the price of the thing being compared.
 *
 * Each one gets its own kind and its own line telling a shopper what to do, because
 * "outlier" alone tells them nothing they can act on.
 */

import { isBuyableNow, notBuyableReason, toAvailability, type Availability } from './availability.js'

export type OutlierKind = 'third-party-seller' | 'different-pack' | 'bundle-with-gift' | 'out-of-stock'

export interface OutlierVerdict {
  /** Which kind of not-a-comparison this is, or null when the offer is a fair comparison. */
  kind: OutlierKind | null
  /** Why, in one line, with the numbers that decided it. */
  why: string
  /** What a shopper should do about it. Empty when kind is null. */
  shopper: string
  /**
   * The price is far above the other offers for the same product. This is a flag that sends
   * someone to look at the row, never the decision: a magnitude cannot tell a gouging listing
   * from a clearance, so it must not be what takes a row out. A dear price the shop itself is
   * asking is real and stays, with a note that it is extraordinary.
   */
  dear: boolean
}

/** What is known about an offer when it is judged. */
export interface OfferFacts {
  title: string
  price: number
  /** The seller named on the page, when the shop is a marketplace and names one. */
  seller?: string | null
  /** The shop's own name, when known: "Noon", "Amazon.eg". */
  shopName?: string | null
  /** Units in the pack: 6 for "Pack of 6". */
  packCount?: number | null
  /** Stock as the page states it. */
  stock?: Availability | null
  /** The middle price of the other offers for the same product, when there are enough to have one. */
  medianPrice?: number | null
}

const GIFT =
  /\b(gift|free gift|bundle)\b|\+\s*(?:rock|free|gift|mount|wall|case|cover|game|extra|controller)\b|with (?:a )?(?:free )?(?:tv |wall )?mount/i
const PACK =
  /\bpack of\s*(\d+)|(\d+)\s*(?:pcs|pieces|bottles|units)\b|\b(?:trio|twin|duo|double pack|multipack|bundle)\b/i

/** How far above the shop's own price a marketplace offer has to sit before it is called out. */
const SELLER_RATIO = 1.5

/**
 * Judge one offer against the product it is being compared as.
 *
 * `facts.medianPrice` is the middle of the other offers for the same product. It
 * is what makes "3x the shop's price" a measurement rather than a feeling.
 */
export function classifyOffer(facts: OfferFacts): OutlierVerdict {
  const title = facts.title

  const availability = toAvailability(facts.stock)
  if (!isBuyableNow(availability)) {
    return {
      kind: 'out-of-stock',
      why: `${notBuyableReason(availability)}, so the price cannot be paid`,
      shopper: 'Ignore the price. Nobody can buy it at that number today.',
      dear: false,
    }
  }

  const pack = PACK.exec(title)
  const packCount = facts.packCount ?? (pack ? Number(pack[1] ?? pack[2] ?? 2) : 1)
  if (packCount > 1 || /\b(?:trio|twin|duo|double pack|multipack)\b/i.test(title)) {
    return {
      kind: 'different-pack',
      why: `one price for ${packCount > 1 ? packCount : 'several'} units, not for the single item being compared`,
      shopper: `Do not compare the total. Compare price per unit: divide ${facts.price} by ${packCount > 1 ? packCount : 2}.`,
      dear: false,
    }
  }

  if (GIFT.test(title)) {
    return {
      kind: 'bundle-with-gift',
      why: 'the price includes something else in the box, so it is not the price of this product alone',
      shopper:
        'Compare only if you want the extra item too; otherwise ask the shop for the price without it.',
      dear: false,
    }
  }

  const slug = (v: string) => v.toLowerCase().replace(/[^a-z]/g, '')
  const shop = slug(facts.shopName ?? '')
  const seller = slug(facts.seller ?? '')
  // "Noon" selling through "noon" is the shop; "Dataflow Creative" selling through noon is not.
  const thirdParty = shop !== '' && seller !== '' && !seller.includes(shop) && !shop.includes(seller)
  const ratio =
    facts.medianPrice != null && facts.medianPrice > 0
      ? Math.round((facts.price / facts.medianPrice) * 10) / 10
      : null
  const dear = ratio != null && facts.price >= facts.medianPrice! * SELLER_RATIO
  // Who is selling decides, and it decides at any price. A marketplace seller's 1.1x listing is
  // as much not the shop's price as a 5x one: the shopper would be buying from a stranger with
  // their own delivery and returns. The size only says how loud to say it.
  if (thirdParty) {
    return {
      kind: 'third-party-seller',
      why: `sold by ${facts.seller}, not by the shop${dear ? `, at ${ratio}x the usual price` : ''}`,
      shopper:
        'Buy from the shop itself if it lists the item; if you use this seller, check delivery, returns and warranty first.',
      dear,
    }
  }
  // The shop's own price, and far above the others: real money, and the row stays. The flag
  // goes in the note so the number is quoted with its size known, not mistaken for the rate.
  if (dear) {
    return {
      kind: null,
      why: `about ${ratio}x the usual price for this product, and it is the shop's own price, so it is real`,
      shopper: 'Check the pack and the page before quoting it: the number is real, the surprise is the point.',
      dear: true,
    }
  }

  return { kind: null, why: '', shopper: '', dear: false }
}

/** Does this verdict mean the row should stay out of a comparison? */
export const excludesFromComparison = (v: OutlierVerdict) => v.kind != null
