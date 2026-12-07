/**
 * What product a price is for.
 *
 * A price comparison answers one question: what does this exact thing cost at
 * each shop. Two shops' prices are comparable only when both are for the same
 * product, and a title like "Samsung 55 inch TV" is not the product: the U8000H,
 * the Mini LED and the QLED are three different televisions at three prices.
 *
 * So a listing is reduced to an identity: brand, model code, size and variant.
 * Two listings are the same product only when those agree. When they cannot be
 * determined the listing still has a price, but it is one shop's price for an
 * unidentified product and it belongs in no comparison.
 */

/** Brands as the shops write them. Longest first, so "head & shoulders" wins over a shorter brand inside it. */
const BRANDS: [RegExp, string][] = [
  [/head\s*&\s*shoulders|head and shoulders/, 'head & shoulders'],
  [/oral[- ]?b/, 'oral-b'],
  [/samsung/, 'samsung'],
  [/apple|iphone|ipad/, 'apple'],
  [/xiaomi|redmi|poco/, 'xiaomi'],
  [/\blg\b/, 'lg'],
  [/philips/, 'philips'],
  [/anker/, 'anker'],
  [/tefal/, 'tefal'],
  [/\bjbl\b/, 'jbl'],
  [/logitech/, 'logitech'],
  [/colgate/, 'colgate'],
  [/vaseline/, 'vaseline'],
  [/nivea/, 'nivea'],
  [/ariel/, 'ariel'],
  [/fairy/, 'fairy'],
  [/persil/, 'persil'],
  [/downy/, 'downy'],
  [/juhayna/, 'juhayna'],
  [/domty/, 'domty'],
  // Samsung sells "Crystal UHD" panels, so the oil brand needs its product next to it.
  [/crystal(?=[^.!]{0,30}(?:sunflower|oil|ghee|rice))/, 'crystal'],
  [/tornado/, 'tornado'],
  [/braun/, 'braun'],
  [/bosch/, 'bosch'],
  [/sensodyne/, 'sensodyne'],
  [/pantene/, 'pantene'],
  [/dettol/, 'dettol'],
  [/clorox/, 'clorox'],
]

/** A quantity and its unit: "8kg", "1 L", "43 inch", "20000 mAh", "400ml". */
const SIZE_RE =
  /(\d+(?:[.,]\d+)?)[\s-]*(kg|kgs?|kilogram(?:s)?|g|gr|gram(?:s)?|l|lt|liter(?:s)?|litre(?:s)?|ml|cm|mm|inch(?:es)?|"|\u201d|\u2033|mah|w|watt(?:s)?|gb|tb)(?!\w)/gi
const UNIT: Record<string, string> = {
  kg: 'kg',
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  g: 'g',
  gr: 'g',
  gram: 'g',
  grams: 'g',
  l: 'l',
  lt: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
  ml: 'ml',
  cm: 'cm',
  mm: 'mm',
  inch: 'inch',
  inches: 'inch',
  '"': 'inch',
  '\u201d': 'inch',
  '\u2033': 'inch',
  mah: 'mah',
  w: 'w',
  watt: 'w',
  watts: 'w',
  gb: 'gb',
  tb: 'tb',
}

/** Words that say what kind of thing it is, not which one. They never separate two listings. */
const NOISE = new Set([
  'the',
  'a',
  'an',
  'and',
  'with',
  'for',
  'of',
  'in',
  'by',
  'to',
  'from',
  'on',
  'or',
  'new',
  'model',
  'series',
  'version',
  'international',
  // A market label, like "international": the same handset sold as "Global Version".
  'global',
  'warranty',
  'egypt',
  'original',
  'genuine',
  'tv',
  'television',
  'smart',
  'led',
  'lcd',
  'uhd',
  'fhd',
  'hd',
  'full',
  '4k',
  '8k',
  'resolution',
  'crystal',
  'vision',
  'ai',
  'companion',
  'processor',
  'hdr10',
  'motion',
  'xcelerator',
  'screen',
  'receiver',
  'built',
  'builtin',
  'built-in',
  'digital',
  'analog',
  'inch',
  'inches',
  'size',
  'steam',
  'iron',
  'watt',
  'watts',
  'soleplate',
  'variable',
  'setting',
  'continuous',
  'flow',
  'grams',
  'minute',
  'boost',
  'thin',
  'light',
  'fabrics',
  'hz',
  'easy',
  'speed',
  'non',
  'stick',
  'body',
  'lotion',
  'skin',
  'care',
  'moisturizing',
  'moisturising',
  'ml',
  'power',
  'bank',
  'portable',
  'charger',
  'charging',
  'fast',
  'port',
  'ports',
  'cable',
  'cables',
  'built-in',
  'integrated',
  'wired',
  'wireless',
  'bluetooth',
  'speaker',
  'waterproof',
  'battery',
  'pack',
  'pcs',
  'piece',
  'pieces',
  'count',
  'bundle',
  'multipack',
  'unit',
  'single',
  'dual',
  'sim',
  'toothpaste',
  'whitening',
  'strips',
  'longer',
  'lasting',
  'cooling',
  'anticavity',
  'mint',
  'flavored',
  'flavoured',
  'teeth',
  'stains',
  'remove',
  'restore',
  'natural',
  'whiteness',
  'powder',
  'concentrated',
  'ultra',
  'automatic',
  'detergent',
  'laundry',
  'washing',
  'fabric',
  'softener',
  'liquid',
  'gel',
  'milk',
  'cheese',
  'oil',
  'sunflower',
  'food',
  'drink',
  'beverage',
  'fresh',
  'long',
  'life',
  'shampoo',
  'anti',
  'dandruff',
  'hair',
  'scalp',
  'shower',
  'gel',
  'soap',
  'bar',
  'game',
  'gaming',
  'mouse',
  'keyboard',
  'rgb',
  'lightsync',
  'sensor',
  'button',
  'buttons',
  'phone',
  'smartphone',
  'mobile',
  'gb',
  'ram',
  'storage',
  '5g',
  '4g',
  'lte',
  'dual-sim',
  'blender',
  'fryer',
  'air',
  'microwave',
  'solo',
  'grill',
  'oven',
  'fan',
  'stand',
  'blades',
  'speed',
  'speeds',
  'adjustable',
  'height',
  'remote',
  'control',
  'scent',
  // A category, not a variant: "antiperspirant roll on" and "roll on" are the same stick.
  'antiperspirant',
  'deodorant',
  'flavour',
  'flavor',
  'fragrance',
  'litre',
  'liter',
  'dpi',
  'programmable',
  'memory',
  'on-board',
  'board',
  'lighting',
  'customizable',
  'customisable',
  'mac',
  'pc',
  'water',
  'resistant',
  'black',
  'white',
  'blue',
  'red',
  'silver',
  'grey',
  'gray',
  'green',
  'pink',
  'purple',
  'gold',
  'beige',
  'navy',
  'midnight',
  'ultramarine',
  'graphite',
  // A phone's colour is a finish of one model, not a second product: Carrefour's A56 256 GB
  // is "Awesome Olive" and Raya's is "Awesome Graphite", and the two compared with nothing
  // until the finish stopped being part of the key. "olive oil" is a kind, not a colour.
  'olive',
  'titanium',
  'titan',
  'squad',
])

/**
 * Words that name a variant of the same product: a scent, a flavour, a formula.
 * Marketing words ("Mini LED", "QLED", "Advanced") are not here on purpose: shops
 * use them loosely, and a variant that splits a real comparison is worse than one
 * that leaves two listings apart.
 */
const VARIANT = new Set([
  'lavender',
  'bukhoor',
  'downy',
  'freshness',
  'valley',
  'dew',
  'aloe',
  'soothe',
  'cocoa',
  'radiant',
  'charcoal',
  'bamboo',
  'ultrafreeze',
  'lemon',
  'orange',
  'tea',
  'mango',
  'vanilla',
  'coconut',
  'shea',
  'honey',
  'menthol',
  'herbal',
  'argan',
  'silk',
  'smooth',
  'silky',
  'protein',
  'sensitive',
  'complete',
  'protect',
  'pump',
  'cavity',
  'full',
  'cream',
  'skimmed',
  'lactose',
  'optic',
  'classic',
])

/**
 * The kind of thing a grocery title names, where two kinds under one brand are two
 * products. "Crystal Sunflower Oil" and "Crystal Corn Oil" are the same brand, the same
 * size and the same bottle, and they are not the same product; but the words that tell
 * them apart ("oil", "sunflower", "corn") are noise words for every other kind of
 * listing, so they were dropped and both products lost their identity entirely: on
 * 7 Dec 2026 Crystal sunflower oil had rows from three shops and compared with nothing.
 *
 * The list is deliberately short and each entry is a kind a person would name. A kind
 * that is missing leaves a product uncompared, which is safe; a kind that is wrong
 * would put two different products in one row, which is not.
 */
const KINDS: [RegExp, string][] = [
  [/sunflower oil/, 'sunflower oil'],
  [/corn oil/, 'corn oil'],
  [/olive oil/, 'olive oil'],
  [/(?:vegetable|blend(?:ed)?|mixed) oil/, 'vegetable oil'],
  [/\bghee\b/, 'ghee'],
  [/dish\s?washing|dish cleaner/, 'dishwashing liquid'],
  [/dishwasher (?:tablets|capsules|pods)/, 'dishwasher tablets'],
  [/fabric softener|\bsoftener\b/, 'fabric softener'],
  [/\brice\b/, 'rice'],
  [/\bsugar\b/, 'sugar'],
  [/\btea\b/, 'tea'],
]

/**
 * A model code: letters and digits together ("UA43F6000FUXEG", "U8000H", "GC1742/46", "A56").
 * It starts at a word boundary, so the tail of an ordinary word cannot become a model:
 * "POWDER3" used to yield "WDER3", and a shop's catalogue digit turned a scent into a model.
 */
const MODEL_RE = /\b[a-z]{0,4}\d{1,}[a-z0-9]*(?:[\/-][a-z0-9]+)*/gi
/** A year in a title is not a model. */
const YEAR = /^(19|20)\d{2}$/
/** A number with a spec abbreviation after it is a measurement, not a model code: "8000DPI", "50HZ". */
const SPEC_TAIL = /^\d+[A-Z]+$/
const SPECS = new Set([
  'DPI',
  'HZ',
  'BTU',
  'MP',
  'FPS',
  'RPM',
  'LM',
  'LUMENS',
  'W',
  'MAH',
  'GB',
  'TB',
  'ML',
  'KG',
  'MM',
  'CM',
  'K',
  'IN',
  'P',
])

export interface Identity {
  /** The shop's brand name, normalised, or null when the title never names one. */
  brand: string | null
  /** Model codes as written, uppercased, without the sizes. */
  models: string[]
  /** Quantities with their units, as "8kg", "1l", "43inch", "20000mah". */
  sizes: string[]
  /** Variant words (scent, formula, range) that name which version of the product this is. */
  variants: string[]
  /** The kind of grocery item the title names ("sunflower oil"), or null when it names none. */
  kind: string | null
  /** True only when the brand and something that identifies the product were both found. */
  confident: boolean
  /** A stable key for grouping: two listings share it only when they are the same product. */
  key: string | null
}

/**
 * Shops misspell the same word differently, and a misspelt variant word splits a real
 * comparison: Carrefour writes "Lavendar" where Spinneys writes "Lavender", which put the
 * same 8kg pack in two different products until it was measured.
 */
const SPELLING: [RegExp, string][] = [
  [/\blavendar\b/g, 'lavender'],
  [/\blavander\b/g, 'lavender'],
  [/\blavande\b/g, 'lavender'],
  [/\bsulpha?te\b/g, 'sulfate'],
  [/\bcolou?r\b/g, 'color'],
  [/\bflavou?r\b/g, 'flavor'],
  [/\bfibre\b/g, 'fiber'],
  [/\byogh?urt\b/g, 'yogurt'],
  [/\bmayonna?ise\b/g, 'mayonnaise'],
  [/\bpowdre\b/g, 'powder'],
  // Spinneys writes the same Ariel scent as "BUKHOUR2"; the digit is its catalogue code.
  [/\bbukh?our\d*\b/g, 'bukhoor'],
  [/\bdetergant\b/g, 'detergent'],
]

/**
 * A word as the key sees it. Shops spell the same word differently and every difference
 * silently becomes a second product that can never be compared to the first: Carrefour's
 * "Lavendar" against Spinneys' "Lavender" split one 8 kg pack in two on 7 Dec 2026. The
 * raw name is kept beside the key for a person to read; it is not the key.
 */
export function normaliseWord(word: string): string {
  let w = word.toLowerCase()
  for (const [re, to] of SPELLING) w = w.replace(re, to)
  w = w.replace(/[^a-z0-9\u0600-\u06ff]/g, '')
  // A shop's catalogue digit on an ordinary word is not part of the word: "POWDER3" is
  // "powder" and "BUKHOUR2" is "bukhoor". Strip it only when what is left is a word the key
  // already knows, so a real code ("U8000H", "A56") keeps its digits.
  const stripped = w.replace(/\d+$/, '')
  if (stripped && stripped !== w && (NOISE.has(stripped) || VARIANT.has(stripped))) return stripped
  return w
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u00d7]/g, 'x')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => {
      let out = w
      for (const [re, to] of SPELLING) out = out.replace(re, to)
      return out
    })
    .join(' ')

/** Sizes in a title, normalised so "8 KG", "8Kg" and "8kg" are one size. */
export function sizesOf(title: string): string[] {
  const out = new Set<string>()
  for (const m of norm(title).matchAll(SIZE_RE)) {
    const unit = UNIT[m[2].toLowerCase()]
    if (!unit) continue
    const n = Number(m[1].replace(',', '.'))
    if (!Number.isFinite(n)) continue
    out.add(`${n}${unit}`)
  }
  // Egyptian grocery titles write kilograms as "8K" ("Ariel ... 8K"), but "4K" in a
  // television title is a resolution, so a bare K is only a kilogram next to a grocery.
  if (/detergent|powder|laundry|milk|oil|rice|cheese|sugar|ghee|softener|shampoo/i.test(title)) {
    for (const m of norm(title).matchAll(/(\d+(?:[.,]\d+)?)\s*k(?!\w)/gi))
      out.add(`${Number(m[1].replace(',', '.'))}kg`)
  }
  return [...out].sort()
}

/**
 * The identity of the product a title names. `brand` and the sizes are read from
 * the whole title; model codes and variants are read from what is left after the
 * sizes and the words that only say what kind of thing it is are taken out.
 */
/** Arabic script, including the Arabic-Indic digits that sit inside the same block. */
const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g

/**
 * A shop's own-language name for the same product is a translation, not a variant.
 *
 * "Crystal Sunflower Oil - 5 Liter (كريستال زيت عباد الشمس 5 لتر)" and "Crystal Sunflower Oil -
 * 5 Liter" are one product: the bracket is the shop telling an Arabic reader what the row says,
 * and every one of its words would otherwise become a fingerprint token and split the product in
 * two. Dropped only when a Latin title is left behind, so a catalogue that names its products in
 * Arabic alone still has a name to read.
 */
function dropTranslation(title: string): string {
  if (!/\p{Script=Latin}/u.test(title)) return title
  return title.replace(ARABIC_SCRIPT, ' ')
}

/**
 * "5G" in a phone title is a network, not five grams. The size reader matches a number and a
 * unit, and G is grams, so an iPhone's key carried "5g" as a size and the same handset at two
 * shops got two keys. Stripped only where the title names a phone or a network, so "5 g" of
 * coffee keeps its weight.
 */
const NETWORK = /\b[2345]\s?g\b/gi
const PHONE = /\b(sim|lte|ram|iphone|galaxy|redmi|poco|infinix|realme|oppo|vivo|nokia|honor|smartphone|mobile|tablet)\b/i
function dropNetworkSpecs(title: string): string {
  return PHONE.test(title) ? title.replace(NETWORK, ' ') : title
}

/**
 * THE RULE FOR ANY CHECK ON IDENTITY, written here because this is where the next one goes:
 *
 *   A check must test what a token MEANS in its position, never that it is PRESENT.
 *
 * Every identity bug in this file has been the same defect wearing a different title. On 7 Dec 2026
 * alone: the model reader found a letter and a number in "A56" and concluded "the article a plus 56";
 * the size check found a number in common between 128 GB and 256 GB (the 8 GB of RAM) and concluded
 * "the same phone"; the seller check found the shop's name inside "Rayashop Mobile" and concluded
 * "the shop"; the offer check found a seller string on noon's own grocery arm and concluded "a
 * stranger". Presence is cheap and it is always there; meaning is the question.
 *
 * So before writing the next rule, ask it directly: could this rule pass on a title where the token
 * means something else? "5G" is a network, not five grams. "43 inch" is a panel, not a pack. "A56" is
 * a model family, not an article. If the rule can pass while the token means something else, it is
 * not finished, and the test to write is the title where the token means the other thing.
 */
export function productIdentity(title: string): Identity {
  // "with touch of downy" is how two shops say the same variant: the fingerprint word is
  // "downy", and the phrase in front of it is the copywriter's, not a second product.
  const t = norm(dropNetworkSpecs(dropTranslation(title)).replace(/\btouch\s+of\b/gi, ' '))
  const brand = BRANDS.find(([re]) => re.test(t))?.[1] ?? null
  const sizes = sizesOf(t)
  const rest = t.replace(SIZE_RE, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ')

  const models = new Set<string>()
  const variantCodes = new Set<string>()
  for (const m of rest.matchAll(MODEL_RE)) {
    const tok = m[0].toUpperCase()
    if (tok.length < 3 || YEAR.test(tok)) continue
    // The rule, written once: a shop's catalogue code is not a model code. Shops hang a
    // digit or a short suffix on an ordinary word ("BUKHOUR2", "LAVENDER3") and the model
    // reader happily calls it a model, which splits one product in two. So a token whose
    // letters are a word the key already knows is that word: a variant if it is a variant,
    // nothing at all if it is noise.
    const alpha = normaliseWord(m[0].replace(/\d+/g, ''))
    // A single letter in front of digits is a model family, not a word: "A56", "A16", "S24".
    // The word rule below is for catalogue codes hung on real words ("BUKHOUR2"), and it read
    // "A56" as the article "a" and threw the model away, which left every Samsung A-series
    // handset unidentified and uncomparable on 7 Dec 2026.
    const isWord = alpha.length >= 3
    if (isWord && VARIANT.has(alpha)) {
      variantCodes.add(alpha)
      continue
    }
    if (isWord && NOISE.has(alpha)) continue
    if (!/[A-Z]/.test(tok) || !/\d/.test(tok)) continue
    if (SPEC_TAIL.test(tok) && SPECS.has(tok.replace(/^\d+/, ''))) continue
    models.add(tok)
  }

  const words = rest.split(' ').filter(Boolean)
  // The kind is already in the key; its own words ("dishwashing", "liquid") are not a
  // fingerprint, or a shop that adds "Concentrated" to the front becomes a second product.
  const kindOf = KINDS.find(([re]) => re.test(t))?.[1] ?? null
  const kindWords = new Set((kindOf ?? '').split(' ').map((w) => normaliseWord(w)).filter(Boolean))
  const variants = new Set<string>()
  const fingerprint = new Set<string>()
  for (const raw of words) {
    const w = normaliseWord(raw)
    if (!w || NOISE.has(w) || kindWords.has(w)) continue
    // A variant word is already in the key as a variant. Counting it again in the
    // fingerprint makes "with Lavender Scent" a different product from "Lavender".
    if (VARIANT.has(w)) {
      variants.add(w)
      continue
    }
    if (/^\d+$/.test(w)) continue
    // Brand words are not part of what makes this listing different from another of the same brand.
    if (brand && w.replace(/[^a-z]/g, '') === brand.replace(/[^a-z]/g, '')) continue
    if ([...models].some((m) => m.toLowerCase().includes(w) || w.includes(m.toLowerCase()))) continue
    fingerprint.add(w)
  }

  for (const v of variantCodes) variants.add(v)
  const modelList = [...models].sort()
  const variantList = [...variants].sort()
  const fpList = [...fingerprint].sort()
  const kind = kindOf
  // A model code identifies the product even when the title never names the brand.
  const confident =
    (brand != null || modelList.length > 0) &&
    (modelList.length > 0 || variantList.length > 0 || kind != null || fpList.length > 0)
  const key = confident
    ? [
        brand,
        modelList.join('+') || '-',
        variantList.join('+') || '-',
        sizes.join('+') || '-',
        kind ?? '-',
        fpList.join('+') || '-',
      ].join('|')
    : null
  return { brand, models: modelList, sizes, variants: variantList, kind, confident, key }
}

/** Does one model code name the same model as the other? "UA43F6000FUXEG" and "43F6000F" do. */
function modelsOverlap(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()]
  if (x === y) return true
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  return short.length >= 4 && long.includes(short)
}

/**
 * Two sizes of the same unit disagree only when they have nothing in common.
 * "43 inch" against "43 inch and a 26-63 inch wall mount" is the same television
 * sold with a gift; "43 inch" against "55 inch" is two televisions.
 */
function sizesConflict(a: string[], b: string[]): boolean {
  const byUnit = (list: string[]) => {
    const m = new Map<string, Set<string>>()
    for (const s of list) {
      const unit = s.replace(/^[\d.]+/, '')
      if (!m.has(unit)) m.set(unit, new Set())
      m.get(unit)!.add(s.replace(unit, ''))
    }
    return m
  }
  const [x, y] = [byUnit(a), byUnit(b)]
  for (const [unit, values] of x) {
    const other = y.get(unit)
    if (!other) continue
    const shared = [...values].filter((v) => other.has(v)).length
    if (shared === 0) return true
    // A phone names two quantities in the same unit: 128 GB of storage and 8 GB of RAM.
    // Overlap alone then hides the difference, because the RAM matches while the storage
    // does not, and a 128 GB handset was compared against a 256 GB one on 7 Dec 2026. When
    // both titles name the same number of quantities of a unit, they must be the same ones;
    // a title with an extra size (a television plus a wall mount) is still the same product.
    if (values.size === other.size && shared < values.size) return true
  }
  return false
}

/**
 * Are these two listings the same product?
 *
 * Both must name the brand. Either both carry a model code and the codes agree,
 * or neither does and their remaining words agree; one with a code and one
 * without is not a match, because the code is exactly what tells them apart.
 * A disagreement about a size of the same unit, or about a variant word, means
 * two products even when the model code looks the same.
 */
export function sameProduct(a: Identity, b: Identity): boolean {
  if (!a.confident || !b.confident) return false
  // A title that never names the brand can still name the model ("UA55U8000HUXEG"),
  // and a long model code is the product. One unknown brand may pair on that; two
  // different known brands never do.
  const strongModel = a.models.some((m) =>
    b.models.some((n) => {
      const [x, y] = [m.toLowerCase(), n.toLowerCase()]
      const [short, long] = x.length <= y.length ? [x, y] : [y, x]
      return short.length >= 6 && long.includes(short)
    }),
  )
  if (a.brand && b.brand && a.brand !== b.brand) return false
  if ((!a.brand || !b.brand) && !strongModel) return false
  if (sizesConflict(a.sizes, b.sizes)) return false
  const bothModels = a.models.length > 0 && b.models.length > 0
  const noModels = a.models.length === 0 && b.models.length === 0
  if (bothModels) {
    if (!a.models.some((m) => b.models.some((n) => modelsOverlap(m, n)))) return false
    return a.variants.join('+') === b.variants.join('+')
  }
  if (noModels) {
    if (a.variants.join('+') !== b.variants.join('+')) return false
    return a.key === b.key
  }
  return false
}

/**
 * Group listings by the product they are for. A group of one is a price with
 * nothing to compare it to, which is the honest result for a shop that stocks a
 * model no other shop carries.
 */
export function groupByProduct<T extends { title: string }>(items: T[]): T[][] {
  const groups: { ids: Identity[]; items: T[] }[] = []
  for (const item of items) {
    const id = productIdentity(item.title)
    const home = groups.find((g) => g.ids.some((other) => sameProduct(id, other)))
    if (home) {
      home.items.push(item)
      home.ids.push(id)
    } else {
      groups.push({ ids: [id], items: [item] })
    }
  }
  return groups.map((g) => g.items)
}
