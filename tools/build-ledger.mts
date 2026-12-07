/**
 * Build data/ledger.jsonl from the sweep's working ledger.
 *
 * One row is one shop's price for one product. The product fields are mandatory:
 * a row without a title, a product URL and a shop is not a price. Status says how
 * far the evidence goes, so a report can quote the VERIFIED rows and say what the
 * rest are instead of printing them all the same.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { productIdentity, sameProduct, type Identity } from '../libs/egypt-price-scraper/src/identity.js'
import { classifyOffer } from '../libs/egypt-price-scraper/src/outlier.js'
import { partitionRows } from '../libs/egypt-price-scraper/src/ledger-rows.js'
import {
  ageHours,
  endedBeforeRead,
  markStaleReads,
  offerCoverage,
  STALE_AFTER_HOURS,
  type Offer,
} from '../libs/egypt-price-scraper/src/offers.js'
import {
  displayUnitPrice,
  familyOf,
  isUnitComparable,
  normaliseSize,
  rankByUnit,
  sizeFromTitle,
  unitPrice,
} from '../libs/egypt-price-scraper/src/unitprice.js'

const SRC = process.argv[2] ?? '/downloads/sweep/ledger.jsonl'
const OUT = process.argv[3] ?? 'data/ledger.jsonl'

/** Reads that disagree with an independent read of the same page. Kept explicit: a conflict is not averaged. */
const CONFLICTS: { shop: string; match: RegExp; other: string; note: string }[] = []

const packOf = (title: string) => {
  const m = /pack of\s*(\d+)/i.exec(title) ?? /(\d+)\s*(?:pcs|pieces)\b/i.exec(title)
  return m ? Number(m[1]) : 1
}

const read = readFileSync(SRC, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))

// A read that disagrees with an earlier read of the same URL is not a price: one of the
// two came from a cache, and from here there is no telling which. The older one goes.
const { fresh, stale } = markStaleReads(read as ((typeof read)[number] & { offer?: Offer | null })[])

// A row without a page is refused with a reason and written down. Filtering it out
// silently makes a price with no source look like a price that was never offered.
const { accepted: rows, rejected } = partitionRows(fresh)
const staleRejected = stale.map((s) => ({
  reason: s.kind,
  shop: s.row.shop ?? null,
  price: s.row.price ?? null,
  query: s.row.q ?? null,
  row: { ...s.row, why: s.why },
}))
const allRejected = [...rejected, ...staleRejected]
writeFileSync(
  'data/rejected.jsonl',
  allRejected.map((r) => JSON.stringify(r)).join('\n') + (allRejected.length ? '\n' : ''),
)

// The offer filter only fires where a shop publishes an offer, so how much of it is
// armed is a measured number, printed with the build, not a claim.
const coverage = offerCoverage(read as Parameters<typeof offerCoverage>[0])
const tooOld = rows.filter((r) => (ageHours(r.at) ?? 0) > STALE_AFTER_HOURS).length

const out = rows.map((r) => {
  const id = productIdentity(r.productTitle)
  const conflict = CONFLICTS.find((c) => c.shop === r.shop && c.match.test(r.productTitle))
  // A price the shop's own API gave is not a page price: it is a reading of the shop's
  // data that can disagree with the page, and it is counted in its own column.
  const apiOnly = r.verified === 'api'
  const status = !r.confirmed
    ? 'NOT VERIFIED'
    : (r as { unavailable?: boolean }).unavailable
      ? 'UNAVAILABLE'
      : apiOnly
        ? 'API ONLY'
        : conflict
          ? 'CONFLICTING SOURCES'
          : id.confident
            ? 'VERIFIED'
            : 'PARTIALLY VERIFIED'
  return {
    product: r.productTitle,
    url: r.url,
    shop: r.shop,
    price: r.price,
    currency: 'EGP',
    recordedAt: r.at ?? new Date().toISOString(),
    model: id.models.join(' ') || null,
    size: id.sizes.join(' ') || null,
    // The shop's own words for the size always sit beside the normalised one: a
    // misread size is only ever found by comparing the two.
    sizeRaw: sizeFromTitle(r.productTitle),
    ...(() => {
      // Only goods are priced per unit: "4K" in a television title is not four kilos.
      const comparable = isUnitComparable(r.cat)
      const u = comparable ? unitPrice(r.price, normaliseSize(sizeFromTitle(r.productTitle))) : null
      // unsized means "sold by weight or volume and the shop did not publish a size".
      // A television has no pack size, so it is unitComparable: false, not unsized.
      // What a person reads: per kilo for a big pack, per 100 g or 100 ml under one.
      const shown = comparable
        ? displayUnitPrice(r.price, normaliseSize(sizeFromTitle(r.productTitle)))
        : null
      return {
        unitComparable: comparable,
        unitPrice: u ? { value: u.value, unit: u.unit, label: u.label } : null,
        unitPriceDisplay: shown?.label ?? null,
        unsized: u == null && comparable,
      }
    })(),
    packCount: packOf(r.productTitle),
    condition: /refurbish|renewed|open[ -]box|pre-?owned/i.test(r.productTitle) ? 'refurbished' : 'new',
    stock: r.stock ?? null,
    seller: r.seller ?? null,
    // A shop that could not be read at all is a blind spot in the comparison, and the
    // record has to say so instead of looking like ordinary coverage.
    unreachable: (r as { unreachable?: string | null }).unreachable ?? null,
    // The offer travels with the price: without it the row cannot say whether it is old.
    offer: r.offer ?? null,
    // The page's own end date is before the read: an expired offer, so not a current price.
    offerEnded: endedBeforeRead(r.offer, r.at),
    brand: id.brand,
    variants: id.variants,
    identityConfident: id.confident,
    productKey: id.key,
    status,
    evidence: r.verified ?? (r.confirmed ? 'page' : 'none'),
    query: r.q,
    category: r.cat,
    note: [r.note, conflict?.note].filter(Boolean).join(' | '),
    // A caveat stated in the working ledger travels into every place the price is quoted.
    caveat: (r as { caveat?: string | null }).caveat ?? null,
  }
})

// Judge each offer, then judge again with the median of its product so that a
// marketplace seller can be measured against what the shop itself charges.
const SHOP_NAME: Record<string, string> = {
  noon: 'Noon',
  amazon: 'Amazon.eg',
  metro: 'Metro',
  spinneys: 'Spinneys',
  hyperone: 'HyperOne',
  btech: 'B.TECH',
  raya: 'Raya',
  dream2000: 'Dream2000',
  homzmart: 'Homzmart',
  elbadr: 'Elbadr',
  kimostore: 'Kimostore',
}
const verdicts = new Map<number, ReturnType<typeof classifyOffer>>()
out.forEach((r, i) => {
  verdicts.set(
    i,
    classifyOffer({
      title: r.product,
      price: r.price,
      seller: r.seller,
      shopName: SHOP_NAME[r.shop] ?? r.shop,
      packCount: r.packCount,
      stock: r.stock,
    }),
  )
})
const clustersForMedian: { key: string; idx: number[] }[] = []
out.forEach((r, i) => {
  if (!r.productKey || r.status === 'NOT VERIFIED' || verdicts.get(i)!.kind) return
  // The "usual price" is the middle of the same brand and the same size, which is
  // what makes a marketplace seller's 3x measurable even when its listing is worded
  // differently from the shop's own.
  const family = `${r.brand ?? ''}|${r.size ?? ''}`
  const home = clustersForMedian.find((c) => c.key === family)
  if (home) home.idx.push(i)
  else clustersForMedian.push({ key: family, idx: [i] })
})
for (const c of clustersForMedian) {
  const prices = c.idx.map((i) => out[i].price).sort((a, b) => a - b)
  const median = prices[Math.floor(prices.length / 2)]
  for (const i of c.idx) {
    const r = out[i]
    verdicts.set(
      i,
      classifyOffer({
        title: r.product,
        price: r.price,
        seller: r.seller,
        shopName: SHOP_NAME[r.shop] ?? r.shop,
        packCount: r.packCount,
        stock: r.stock,
        medianPrice: median,
      }),
    )
  }
}
out.forEach((r, i) => {
  const v = verdicts.get(i)!
  // Two different things come out of the verdict. A kind is a reason the row cannot be compared
  // and it leaves the comparison. `dear` on its own is only a flag: the shop's own price, far
  // above the others, stays with a note, because the number is real and hiding it hides a price.
  ;(r as Record<string, unknown>).outlier = v.kind ? { kind: v.kind, why: v.why, shopper: v.shopper } : null
  ;(r as Record<string, unknown>).extraordinary = !v.kind && v.dear ? v.why : null
})

const order = {
  VERIFIED: 0,
  'PARTIALLY VERIFIED': 1,
  UNAVAILABLE: 2,
  'CONFLICTING SOURCES': 3,
  'API ONLY': 4,
  'NOT VERIFIED': 5,
} as Record<string, number>
out.sort(
  (a, b) =>
    (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
    String(a.productKey).localeCompare(String(b.productKey)) ||
    a.price - b.price,
)
writeFileSync(OUT, out.map((r) => JSON.stringify(r)).join('\n') + '\n')

const offerEnded = out.filter((r) => r.offerEnded).length
const byStatus = out.reduce<Record<string, number>>(
  (m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }),
  {},
)
// One product, one group: two rows join only when their identities name the same product.
const clusters: { ids: Identity[]; shops: Set<string>; prices: number[]; key: string }[] = []
for (const r of out) {
  if (!r.productKey || r.status === 'NOT VERIFIED') continue
  // A product nobody can buy, a pack of six and one seller's asking price are not
  // comparisons: each is excluded by the kind classifyOffer gave it.
  // A confirmed price for something the page says is not for sale is not a comparison.
  if (r.status === 'UNAVAILABLE' || r.outlier) continue
  const id = productIdentity(r.product)
  const home = clusters.find((c) => c.ids.some((other) => sameProduct(id, other)))
  if (home) {
    home.ids.push(id)
    home.shops.add(r.shop)
    home.prices.push(r.price)
  } else clusters.push({ ids: [id], shops: new Set([r.shop]), prices: [r.price], key: r.productKey })
}
const comparisons = clusters.filter((c) => c.shops.size >= 2)
console.log(
  JSON.stringify({
    rows: out.length,
    rejected: allRejected.map((r) => `${r.reason}: ${r.shop} ${r.price ?? ''} ${r.query ?? ''}`.trim()),
    stale: stale.filter((s) => s.kind === 'stale').length,
    superseded: stale.filter((s) => s.kind === 'superseded').length,
    offerFilter: `${coverage.either} of ${coverage.shops} shops publish a discount or an offer end (discount ${coverage.discount}, end ${coverage.endsAt})`,
    olderThanHours: `${tooOld} rows older than ${STALE_AFTER_HOURS}h`,
    offerEnded: `${offerEnded} rows show an offer that had already ended when read`,
    byStatus,
    apiOnly: out.filter((r) => r.status === 'API ONLY').length,
    unavailable: out.filter((r) => r.status === 'UNAVAILABLE').length,
    productGroups: clusters.length,
    comparableGroups: comparisons.length,
  }),
)
const sizedByShop = out.reduce<Record<string, number>>(
  (m, r) => (!r.unsized ? { ...m, [r.shop]: (m[r.shop] ?? 0) + 1 } : m),
  {},
)
const unsizedByShop = out.reduce<Record<string, number>>(
  (m, r) => (r.unsized ? { ...m, [r.shop]: (m[r.shop] ?? 0) + 1 } : m),
  {},
)
console.log(
  'sized/unsized by shop:',
  JSON.stringify(
    Object.fromEntries(
      [...new Set([...Object.keys(sizedByShop), ...Object.keys(unsizedByShop)])]
        .sort()
        .map((k) => [k, `${sizedByShop[k] ?? 0}/${unsizedByShop[k] ?? 0}`]),
    ),
  ),
)
console.log('rows with a unit price:', out.filter((r) => r.unitPrice).length, 'of', out.length)
// The unit-price view: families of one product in several pack sizes, ranked per
// kilo or per litre, with the pack price shown beside it and the unsized rows kept
// apart. Ranked and unsized rows are never printed in one ordering.
const families = new Map<string, typeof out>()
for (const r of out) {
  if (!r.unitComparable) continue
  const f = familyOf(r.product)
  if (!f) continue
  families.set(f, [...(families.get(f) ?? []), r])
}
const unitFamilies = [...families.entries()]
  .filter(
    ([, rows]) => new Set(rows.map((r) => r.unitPrice?.unit)).size === 1 && rows.some((r) => r.unitPrice),
  )
  .map(([family, rows]) => {
    // The outlier module runs first. A marketplace seller at three times the price,
    // or a pack nobody can buy, is removed from the ranking and shown with its
    // reason: a "cheapest per kilo" list is believed faster than a raw price, so a
    // wrong entry in it does more damage.
    const clean = rows.filter((r) => !r.outlier)
    const excluded = rows.filter((r) => r.outlier)
    const { ranked, unsized } = rankByUnit(clean)
    const brief = (r: (typeof rows)[number]) => ({
      shop: r.shop,
      price: r.price,
      sizeRaw: r.sizeRaw,
      unitPrice: r.unitPrice!.value,
      outlier: r.outlier?.kind ?? null,
      url: r.url,
    })
    // The pack a shopper reaches for first is the cheapest pack, not the cheapest
    // wash. Naming both, and the gap between them, is the whole point of the module.
    const cheapestPack = [...ranked, ...unsized].sort((a, b) => a.price - b.price)[0]
    const cheapestUnit = ranked[0]
    const packTrapPct =
      cheapestPack && cheapestUnit && cheapestPack.unitPrice && cheapestPack !== cheapestUnit
        ? Math.round((cheapestPack.unitPrice.value / cheapestUnit.unitPrice!.value - 1) * 1000) / 10
        : null
    return {
      family,
      unit: rows.find((r) => r.unitPrice)?.unitPrice?.unit,
      packSizes: new Set(rows.map((r) => r.sizeRaw?.toLowerCase())).size,
      cheapestPack: cheapestPack?.unitPrice ? brief(cheapestPack) : null,
      cheapestUnit: cheapestUnit ? brief(cheapestUnit) : null,
      packTrapPct,
      unitRanked: ranked.map(brief),
      unsized: unsized.map((r) => ({ shop: r.shop, price: r.price, url: r.url })),
      excluded: excluded.map((r) => ({
        shop: r.shop,
        price: r.price,
        sizeRaw: r.sizeRaw,
        kind: r.outlier.kind,
        why: r.outlier.why,
        url: r.url,
      })),
    }
  })
  .filter((f) => f.packSizes > 1)
  .sort((a, b) => a.family.localeCompare(b.family))
writeFileSync('data/unit-price-families.json', JSON.stringify(unitFamilies, null, 2) + '\n')
for (const f of unitFamilies) {
  const trap =
    f.packTrapPct != null && f.cheapestPack && f.cheapestUnit
      ? ` - cheapest pack ${f.cheapestPack.price} (${f.cheapestPack.sizeRaw}, ${f.cheapestPack.shop}) costs ${f.packTrapPct}% more per ${f.unit} than ${f.cheapestUnit.sizeRaw} at ${f.cheapestUnit.shop} (${f.cheapestUnit.unitPrice}/${f.unit})`
      : ' - cheapest pack is also the cheapest per unit'
  console.log(
    `  unit: ${f.family} - ${f.unitRanked.length} sized, ${f.unsized.length} unsized, ${f.excluded.length} excluded by the outlier check${trap}`,
  )
}
for (const c of comparisons.sort((a, b) => b.shops.size - a.shops.size)) {
  console.log(`  ${c.shops.size} shops  ${c.key}  ${Math.min(...c.prices)} - ${Math.max(...c.prices)}`)
}
