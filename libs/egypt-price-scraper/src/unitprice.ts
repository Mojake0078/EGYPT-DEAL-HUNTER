/**
 * The price per kilo, per litre or per piece.
 *
 * A pack price answers the wrong question. Ariel 4.5kg at 339.95 looks cheaper
 * than 8kg at 479 until you divide: 75.54 a kilo against 59.88, so the smaller
 * pack costs 26% more per wash. Every shop that sells groceries knows this - Noon
 * prints "8kg | EGP 65.43/kg" on its own listing - and a comparison that ignores it
 * can point a shopper at the dearer pack and call it a saving.
 *
 * A size we cannot read is never guessed: the row keeps its pack price, is marked
 * unsized, and keeps the shop's own words so that a misread can be found later.
 */

export type SizeUnit = 'kg' | 'l' | 'piece'

export interface NormalisedSize {
  /** How much of the unit the pack holds: 8 for "8 kg", 1.5 for "1.5 L", 6 for a pack of six litres. */
  quantity: number
  unit: SizeUnit
  /** The unit as a shopper says it: "kg", "l", "piece". */
  per: SizeUnit
  /** The shop's own words, always kept beside the normalised value. */
  raw: string
}

export interface UnitPrice {
  /** Money per unit: EGP per kg, per litre, per piece. */
  value: number
  unit: SizeUnit
  /** What one unit of that size costs, in words: "59.88 EGP per kg". */
  label: string
}

const UNITS: [RegExp, SizeUnit, number][] = [
  [/\b(?:kg|kgs|kilo|kilos|kilogram|kilograms)\b/, 'kg', 1],
  // Egyptian shops write eight kilos of detergent as "8K": no g, no space.
  [/^k$/, 'kg', 1],
  [/\b(?:g|gr|gram|grams|جم|جرام)\b/, 'kg', 0.001],
  [/\b(?:l|lt|ltr|liter|liters|litre|litres|لتر)\b/, 'l', 1],
  [/\b(?:ml|ملي|مل)\b/, 'l', 0.001],
  [/\b(?:cl)\b/, 'l', 0.01],
  [/\b(?:pcs|pieces|piece|count|rolls|roll|tissues|sheets|قطع)\b/, 'piece', 1],
]

/**
 * Categories where a product is sold by weight, volume or count, so a price per
 * kilo means something. A 55-inch television is not "unsized": it has no pack size
 * to publish, and calling that a gap would blame the shop for the product.
 */
const GOODS = new Set(['grocery', 'personal care', 'household'])

export function isUnitComparable(category: string | null | undefined): boolean {
  return GOODS.has((category ?? '').toLowerCase())
}

/** A size written in the title, as the shops write it: "8kg", "8 KG", "1.5 L", "400 ml", "8K". */
export function normaliseSize(sizeText: string | null | undefined, packCount = 1): NormalisedSize | null {
  if (!sizeText) return null
  const raw = sizeText.trim()
  const t = raw.toLowerCase()
  // "6 x 1L" carries its own pack count, so the size is six litres.
  const multi = /^\s*(\d+)\s*x\s*/.exec(t)
  const body = multi ? t.slice(multi[0].length) : t
  const m = /(\d+(?:[.,]\d+)?)\s*-?\s*([a-z\u0600-\u06FF]+)/.exec(body)
  if (!m) return null
  const quantity = Number(m[1].replace(',', '.'))
  if (!Number.isFinite(quantity) || quantity <= 0) return null
  for (const [re, unit, factor] of UNITS) {
    if (re.test(m[2])) {
      const packs = (packCount > 1 ? packCount : 1) * (multi ? Number(multi[1]) : 1)
      return { quantity: quantity * factor * packs, unit, per: unit, raw }
    }
  }
  return null
}

/** The size a shop title states, as one string: "8kg", "1.5 l", "400 ml", "pack of 6 x 1 l". */
export function sizeFromTitle(title: string): string | null {
  const pack = /pack of\s*(\d+)/i.exec(title)?.[1] ?? /(\d+)\s*(?:pcs|pieces)\b/i.exec(title)?.[1]
  const m =
    /(\d+(?:[.,]\d+)?)\s*-?\s*(kg|kgs|kilogram(?:s)?|g|gr|gram(?:s)?|ml|cl|l|lt|liter(?:s)?|litre(?:s)?|pcs|pieces|k)(?![\w])/i.exec(
      title,
    )
  if (!m) return null
  return pack && Number(pack) > 1 ? `${pack} x ${m[0]}` : m[0]
}

/**
 * What one unit costs. Null when the size cannot be read, which is a fact about
 * the row and must be shown as such rather than filled in with the pack price.
 */
export function unitPrice(price: number, size: NormalisedSize | null): UnitPrice | null {
  if (!size || size.quantity <= 0 || !Number.isFinite(price) || price <= 0) return null
  const value = Math.round((price / size.quantity) * 100) / 100
  return { value, unit: size.per, label: `${value} EGP per ${size.per}` }
}

/**
 * Rank rows for one product. Rows with a unit price rank by it; rows without one
 * keep their pack price and are returned separately, because a single ordering
 * that silently mixes the two is worse than two lists.
 */
export function rankByUnit<T extends { price: number; unitPrice?: UnitPrice | null }>(
  rows: T[],
): { ranked: T[]; unsized: T[] } {
  const sized = rows
    .filter((r) => r.unitPrice != null)
    .sort((a, b) => a.unitPrice!.value - b.unitPrice!.value)
  const unsized = rows.filter((r) => r.unitPrice == null).sort((a, b) => a.price - b.price)
  return { ranked: sized, unsized }
}

/**
 * The family a pack belongs to: the same product in another size.
 *
 * "Ariel Automatic Powder Lavender 4.5Kg" and "Ariel Automatic Laundry Powder
 * Lavender, 8 kg" are one family, because a shopper choosing between them is
 * choosing a pack size, not a product. The brand and the variant words survive;
 * sizes, pack counts and the words that only say what kind of thing it is are
 * dropped, so a family never merges Lavender with Bukhoor.
 */
const GENERIC = new Set(
  (
    'automatic washing machine machines powder liquid gel detergent laundry fabric softener concentrated ' +
    'mainstream washloads pack of the with for and scent scented fresh freshness touch original regular ' +
    'sensitive full cream milk uht long life sunflower oil ghee rice pouch bottle carton body lotion care ' +
    'intensive dry skin repair anti dandruff shampoo toothpaste pump roll on deodorant antiperspirant ' +
    'invisible men woman women plus cheese istanbolly restore natural stains remove beauty'
  ).split(' '),
)

export function familyOf(title: string): string | null {
  const t = title
    .toLowerCase()
    .replace(/\d+(?:[.,]\d+)?\s*(?:kg|kgs|k|g|gr|grams?|l|lt|liters?|litres?|ml|cl)\b/g, ' ')
    .replace(/pack of\s*\d+/g, ' ')
    .replace(/\b\d+\s*x\s*(?=\d)/g, ' ')
    .replace(/[^a-z\u0600-\u06FF& ]+/g, ' ')
  const words = t.split(/\s+/).filter((w) => w.length > 1 && !GENERIC.has(w) && !/^\d/.test(w))
  if (!words.length) return null
  return [...new Set(words)].sort().join(' ')
}
