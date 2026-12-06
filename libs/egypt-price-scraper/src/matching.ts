import type { Listing } from './types.js'

// Does a listing title name the searched product? Heuristics tuned on
// Egyptian shop titles: accessories, dearer variants and price outliers out.

const STOP = new Set(['the', 'a', 'an', 'and', 'with', 'for', 'of', 'in', 'smart', 'smartwatch', 'watch', 'egypt', 'new', 'original'])
/** Words that name a different, usually dearer, model when they follow the model name. */
const VARIANTS = new Set(['pro', 'plus', 'max', 'ultra', 'lite', 'mini', 'se', 'fe', 'neo', 'prime', 'active', 'gt', 'xl', 'classic', 'edge']) // "Amazfit Active Edge" isn't the Active
const ACCESSORY = /\b(straps?|protector|film|charger|cable|case|cover|bumper|holder|stand|pouch|tempered glass)\b/g
/** "with travel case", "aluminium alloy case", "extra fabric strap": part of the product, not sold for it. */
const INCLUDED = /\b(with|extra|and|plus|included|includes|alloy|metal|aluminium|aluminum|titanium|leather|silicone)\b(\s+\S+){0,3}\s*$|\+\s*$/

/**
 * Arabic words mapped to the words Egyptian shops use in Latin titles, so a
 * query typed in Arabic ("اريال 8 كجم") matches "Ariel Automatic Powder … 8kg".
 * Unknown Arabic words are kept (normalised), so Arabic titles still match
 * Arabic queries word for word.
 */
const AR_ALIASES: Record<string, string> = {
  'اريال': 'ariel', 'برسيل': 'persil', 'تايد': 'tide', 'اوكسى': 'oxi', 'كلوروكس': 'clorox',
  'مسحوق': 'powder', 'غسيل': 'detergent', 'بودره': 'powder', 'سائل': 'liquid',
  'اوتوماتيك': 'automatic', 'غساله': 'washing', 'منظف': 'cleaner',
  'كجم': 'kg', 'كيلو': 'kg', 'كيلوجرام': 'kg', 'كيلوغرام': 'kg', 'جرام': 'g', 'جم': 'g',
  'لتر': 'l', 'ليتر': 'l', 'مل': 'ml',
  'لاب': 'laptop', 'توب': 'laptop', 'لابتوب': 'laptop', 'موبايل': 'mobile', 'هاتف': 'phone',
  'شاشه': 'screen', 'ثلاجه': 'fridge', 'مروحه': 'fan', 'مكواه': 'iron',
}
const AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g
/** Fold Arabic spelling differences: diacritics, alef/ya/ta-marbuta forms, Arabic-Indic digits. */
const foldArabic = (s: string) => s
  .replace(AR_MARKS, '')
  .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
  .replace(/\u0649/g, '\u064A')
  .replace(/\u0629/g, '\u0647')
  .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0))

/** Second-hand stock, which is a different product from the new one at a different price. */
const REFURB = /\b(?:refurbished|renewed|used|open[ -]box|pre-?owned|restored)\b/i

/** Units that turn the number before them into a quantity rather than a model number. */
const UNIT = new Set(['kg', 'k', 'g', 'l', 'ml', 'cm', 'mm', 'tb', 'gb', 'mah', 'w', 'inch', 'pcs', 'pieces'])

/** The spelled-out form of a unit, so "20 litres" is the "20L" a query asks for. */
const UNIT_WORD: Record<string, string> = {
  litre: 'l', litres: 'l', liter: 'l', liters: 'l',
  kilogram: 'kg', kilograms: 'kg', kgs: 'kg',
  gram: 'g', grams: 'g', gr: 'g',
  millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  centimetre: 'cm', centimetres: 'cm', centimeter: 'cm', centimeters: 'cm',
  millimetre: 'mm', millimetres: 'mm', millimeter: 'mm', millimeters: 'mm',
  watt: 'w', watts: 'w', inches: 'inch',
  // Egyptian grocery titles write kilograms as "8K": "Ariel ... 8K" is the 8 kg pack.
  k: 'kg',
}

/**
 * A query typed in Arabic, said with the words Egyptian shops use in their
 * English titles: "اريال 8 كجم" → "ariel 8 kg". Arabic words with no known
 * translation are dropped. Null when the query has no Arabic at all.
 */
export function latinQuery(query: string): string | null {
  if (!/[\u0600-\u06FF]/.test(query)) return null
  const out: string[] = []
  for (const raw of query.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(foldArabic)) {
    const digits = raw.match(/^(\d+(?:\.\d+)?)(.*)$/)
    const word = digits && /[\u0600-\u06FF]/.test(digits[2]) ? digits[2] : raw
    if (digits && word !== raw) out.push(digits[1])
    if (/[\u0600-\u06FF]/.test(word)) {
      const alias = AR_ALIASES[foldArabic(word)]
      if (alias) out.push(alias)
      continue
    }
    out.push(word)
  }
  return out.length ? out.join(' ') : null
}

/** Words of a query or title, lowercased, with Arabic folded and known Arabic words translated. */
const words = (s: string) => s.toLowerCase()
  // A decimal size stays one number: splitting "1.89L" at the dot would leave a bare
  // "1" that answers a query for "1L", and a 1.89 litre bottle would pass for a litre.
  .replace(/(\d)[.\u066B](\d)/g, '$1\u0001$2')
  .split(/[^\p{L}\p{N}\u0001]+/u)
  .map(w => w.replace(/\u0001/g, '.'))
  .filter(Boolean)
  .map(w => /[\u0600-\u06FF]/.test(w) ? (AR_ALIASES[foldArabic(w)] ?? foldArabic(w)) : w)
  // "8kg" and "8كجم" are a quantity and its unit, the same as "8 kg": split them
  // so a query written either way matches a title written the other way.
  .flatMap(w => {
    const m = w.match(/^(\d+(?:\.\d+)?)([a-z\u0600-\u06FF]+)$/)
    if (!m) return [w]
    const unit = AR_ALIASES[foldArabic(m[2])] ?? foldArabic(m[2])
    return UNIT.has(unit) ? [m[1], unit] : [w]
  })
  .map(w => UNIT_WORD[w] ?? w)
  .filter(Boolean)

/** A listing sold for the product rather than the product itself. */
export function isAccessory(title: string, toks: string[]): boolean {
  const t = title.toLowerCase()
  if (/\b(replacement|spare|refill)s? for\b/.test(t)) return true
  // "Compatible with Samsung Galaxy A55 … Case", "For Huawei Watch GT 6 Strap".
  if (/^\s*(compatible (with|for)|for|replacement)\b/.test(t)) return true
  // "Compatible with Huawei Band 10" is an accessory; "compatible with iOS Android" is not.
  for (const m of t.matchAll(/compatible (?:with|for)\s+([^,;|]{0,40})/g)) {
    if (toks.some(tok => words(m[1]).includes(tok))) return true
  }
  for (const m of t.matchAll(ACCESSORY)) {
    if (toks.includes(m[1])) continue
    const before = t.slice(Math.max(0, m.index! - 40), m.index)
    if (/\bfor\s*$/.test(before)) return true
    // "Silicone Strap for Huawei Watch GT 6", "Case Compatible with…": made for the product.
    // ("Case forApple AirPods": shop titles glue words together.)
    if (/^\w*\s+(?:for\b|for(?=apple|iphone|samsung|galaxy|huawei|xiaomi|airpods)|compatible\b)/.test(t.slice(m.index!))) return true
    // "AirPods Pro 2 Silicone Case": a soft case or cover is sold for the product
    // (a watch's "aluminium alloy case" is its body; a "silicone strap" comes with it).
    if (/^(?:case|cover)$/.test(m[1]) && /\b(silicone|leather|tpu|protective|clear)\s*$/.test(before) && !/\bwith\b/.test(before)) return true
    // A list of what's in the box: "with 3 extras: precision head, Venus razor, zip pouch".
    const wider = t.slice(Math.max(0, m.index! - 90), m.index)
    if (INCLUDED.test(before) || (/\bwith\b/.test(wider) && !/\bfor\b/.test(wider))) continue
    return true
  }
  return false
}

/** Query words that must all appear in a listing title. */
export function queryTokens(query: string): string[] {
  return words(query).filter(w => !STOP.has(w))
}

/**
 * A size typed as one word ("140cm") is in the title as a size: "140 cm",
 * "140cm" or one side of "77x140x50 cm" / "160×60×140 cm" (furniture titles).
 */
function hasSize(title: string, tok: string): boolean {
  const m = tok.match(/^(\d+(?:\.\d+)?)(cm|mm)$/)
  if (!m) return false
  for (const g of title.toLowerCase().matchAll(/\d+(?:\.\d+)?(?:\s*[x×*]\s*\d+(?:\.\d+)?)*\s*(cm|mm)\b/g)) {
    if (g[1] === m[2] && (g[0].match(/\d+(?:\.\d+)?/g) ?? [] as string[]).includes(m[1])) return true
  }
  return false
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** "watch8" also matches "watch 8" and "watch-8". */
const loose = (t: string) => escapeRe(t).replace(/(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/g, '[\\s-]*')

/**
 * Does this listing title name the queried product? Every query word must
 * appear (model codes may be split or joined: "BHS 378" ↔ "BHS378"; "Fit 4"
 * ↔ "FIT4"). Rejects accessories for the product and dearer variants
 * ("Fit 4 Pro" when the query is "Fit 4"; "Pro-level sleep" does not count).
 */
export function titleMatches(title: string, query: string): boolean {
  const toks = queryTokens(query)
  if (!toks.length) return false
  const tw = words(title)
  const joined = tw.join('')
  // Brands glued to the next word still count: "Philipsshaver 3000X".
  // A bare number is the number itself, or one side of a size the title writes as a
  // group: "105cm" is the 105 in "105x50 cm", and "20L" the 20 in "20 litres".
  const rawLower = title.toLowerCase()
  const hasNumber = (t: string) => tw.includes(t) || new RegExp(`(?:^|[^\\d.,])${t}(?![\\d])[\\s-]*(?:[x×*]|cm|mm|kg|g\\b|l\\b|ml|w\\b|inch|litre|liter)`).test(rawLower)
  const has = (t: string) => /^\d+$/.test(t)
    ? hasNumber(t)
    : tw.includes(t) || (/\d/.test(t) && joined.includes(t)) || (t.length >= 4 && !/\d/.test(t) && tw.some(w => w.startsWith(t)))
  // Joining neighbours lets "fit 4" match "FIT4" and "bhs 378" match "BHS378".
  for (let i = 0; i < toks.length; i++) {
    if (has(toks[i]) || hasSize(title, toks[i])) continue
    const pair = i + 1 < toks.length ? toks[i] + toks[i + 1] : null
    const prev = i > 0 ? toks[i - 1] + toks[i] : null
    if ((pair && tw.includes(pair)) || (prev && tw.includes(prev))) continue
    // A code glued to its letters ("bhs378") still counts, but a bare number must be
    // the number itself: "20L" is not the "42L" microwave whose wattage reads 1200.
    if (/\d/.test(toks[i]) && !/^\d+$/.test(toks[i]) && joined.includes(toks[i])) continue
    return false
  }

  // A bare number belongs to the word before it: "Band 10" must not match
  // "Band 9 … 10-day battery".
  // The word before it is taken from the query as typed ("Watch 5", not "Redmi 5"),
  // and a letter right after the number is another model ("Nova 2R" isn't "Nova 2").
  const raw0 = title.toLowerCase()
  const qw = words(query)
  for (let i = 1; i < qw.length; i++) {
    if (!/^\d+$/.test(qw[i])) continue
    // "8 kg" is a quantity, not a model number: it need not sit next to its word.
    if (UNIT.has(qw[i + 1] ?? '')) continue
    // One filler word may sit between: "Oraimo 4 Plus" ↔ "Oraimo Watch 4 Plus".
    const prevKept = [...qw.slice(0, i)].reverse().find(w => !STOP.has(w))
    const near = (w: string) => new RegExp(`\\b${escapeRe(w)}\\w*[\\s\\-_]{0,2}(?:(?:watch|smart|series|band)[\\s\\-_]{0,2})?${qw[i]}(?![\\da-z])`).test(raw0)
    if (!near(qw[i - 1]) && !(prevKept && near(prevKept))) return false
  }

  // A bare number right after the model name is another model: "CMF Watch Pro 2" isn't
  // "CMF Watch Pro" (sizes like "44 mm" or "1.43 inch" don't count).
  {
    const lastQ = toks[toks.length - 1]
    const after = raw0.match(new RegExp(`\\b${loose(lastQ)}\\s+(\\d+)(?![\\d.,]*[\\s-]*(?:mm|millimeter|inch|in\\b|"|”|mah|days?|hours?|hrs?|w\\b|%|gb|cm|k\\b|g\\b))`))
    if (after && !toks.includes(after[1])) return false
  }

  // Variant directly after the last query word (or its joined form).
  const last = toks[toks.length - 1]
  const lastJoined = toks.length > 1 ? toks[toks.length - 2] + last : last
  const raw = title.toLowerCase()
  for (const v of VARIANTS) {
    if (toks.includes(v)) continue
    const re = new RegExp(`\\b(?:${loose(last)}|${loose(lastJoined)})\\s*${v}\\b(?!-)`)
    if (re.test(raw)) return false
  }

  // A refurbished, renewed or used unit is not the new product, and its price is not
  // the price of the new one. Only when the query asks for it.
  if (REFURB.test(title) && !REFURB.test(query)) return false

  // A multi-pack is not the single item: "Pack of 6" milk at 535 is not a litre of milk,
  // and a "Trio" of bleach is not one bottle. Only when the query asks for one unit.
  const asksOne = toks.some(t => UNIT.has(t)) && !/\b(?:pack|packs|multipack)\b/i.test(query)
  if (asksOne) {
    const multi = rawLower.match(/\bpack of\s*(\d+)|\b(\d+)\s*(?:pcs|pieces|pack|count|bottles|units)\b|\b(\d+)\s*[x×]\s*\d+(?![\d])(?!\s*(?:cm|mm|m\b|inch|"))|\b(?:trio|twin|duo|double pack|bundle|multipack)\b/)
    const n = multi ? Number(multi[1] ?? multi[2] ?? multi[3] ?? 2) : 0
    if (multi && (n > 1 || /trio|twin|duo|double pack|bundle|multipack/.test(multi[0]))) return false
  }

  return !isAccessory(title, toks)
}

/** Sizes and colours aside, does the title name the product? ("Apple iPhone 17 Pro Max" for "iPhone 17 Pro Max 256GB"). */
export function sameModel(title: string, query: string): boolean {
  const bare = query.replace(/\b\d+(?:\.\d+)?\s?(?:gb|tb)\b(\s+ram\b)?/gi, ' ').replace(/\s+/g, ' ').trim()
  return !!bare && bare !== query.trim() && titleMatches(title, bare)
}

/**
 * Keep listings that name the product, drop price outliers (an accessory
 * that slipped past the title check costs a fraction of the real thing),
 * and keep one listing per URL.
 */
export function filterListings(listings: Listing[], query: string, refPrice: number | null = null, match: (title: string) => boolean = t => titleMatches(t, query)): Listing[] {
  // Far from the price you were quoted means a different product (an accessory, a bundle, another tier).
  const near = (p: number | null) => p == null || refPrice == null || (p >= refPrice * 0.3 && p <= refPrice * 3)
  const matched = listings.filter(l => match(l.title) && near(l.price))
  const prices = matched.map(l => l.price).filter((p): p is number => p != null).sort((a, b) => a - b)
  const median = prices.length ? prices[Math.floor(prices.length / 2)] : null
  // The same product listed twice by one shop (a colour variant without a
  // price, sharing the rating): keep the one with a price.
  const sameKey = (l: Listing) => `${l.source}|${l.title.toLowerCase().slice(0, 60)}|${l.ratingCount ?? ''}`
  const priced = new Set(matched.filter(l => l.price != null).map(sameKey))
  const seen = new Set<string>()
  return matched.filter(l => {
    if (median && l.price != null && prices.length >= 3 && (l.price < median * 0.35 || l.price > median * 3)) return false
    if (l.price == null && priced.has(sameKey(l))) return false
    const key = `${l.source}|${l.url}|${l.title}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Most-reviewed listing per shop first, then cheapest. */
export function rankListings(listings: Listing[]): Listing[] {
  return [...listings].sort((a, b) => (b.ratingCount ?? -1) - (a.ratingCount ?? -1) || (a.price ?? Infinity) - (b.price ?? Infinity))
}
