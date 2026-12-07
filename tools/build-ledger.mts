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

const SRC = process.argv[2] ?? '/downloads/sweep/ledger.jsonl'
const OUT = process.argv[3] ?? 'data/ledger.jsonl'

/** Reads that disagree with an independent read of the same page. Kept explicit: a conflict is not averaged. */
const CONFLICTS: { shop: string; match: RegExp; other: string; note: string }[] = [
  {
    shop: 'metro',
    match: /ariel/i,
    other: '469.95',
    note: 'an independent read of this page saw 469.95; our read saw 555.95 struck through and 489.95 current',
  },
  {
    shop: 'spinneys',
    match: /ariel/i,
    other: '524.95',
    note: 'an independent read of this page saw 524.95; our read saw 629.95 and 479.95',
  },
]

const packOf = (title: string) => {
  const m = /pack of\s*(\d+)/i.exec(title) ?? /(\d+)\s*(?:pcs|pieces)\b/i.exec(title)
  return m ? Number(m[1]) : 1
}

const rows = readFileSync(SRC, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))
  .filter((r) => r.productTitle && r.url && r.shop)

const out = rows.map((r) => {
  const id = productIdentity(r.productTitle)
  const conflict = CONFLICTS.find((c) => c.shop === r.shop && c.match.test(r.productTitle))
  const status = !r.confirmed
    ? 'NOT VERIFIED'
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
    packCount: packOf(r.productTitle),
    condition: /refurbish|renewed|open[ -]box|pre-?owned/i.test(r.productTitle) ? 'refurbished' : 'new',
    brand: id.brand,
    variants: id.variants,
    identityConfident: id.confident,
    productKey: id.key,
    status,
    evidence: r.verified ?? (r.confirmed ? 'page' : 'none'),
    query: r.q,
    category: r.cat,
    note: [r.note, conflict?.note].filter(Boolean).join(' | '),
  }
})

const order = { VERIFIED: 0, 'PARTIALLY VERIFIED': 1, 'CONFLICTING SOURCES': 2, 'NOT VERIFIED': 3 } as Record<
  string,
  number
>
out.sort(
  (a, b) =>
    (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
    String(a.productKey).localeCompare(String(b.productKey)) ||
    a.price - b.price,
)
writeFileSync(OUT, out.map((r) => JSON.stringify(r)).join('\n') + '\n')

const byStatus = out.reduce<Record<string, number>>(
  (m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }),
  {},
)
// One product, one group: two rows join only when their identities name the same product.
const clusters: { ids: Identity[]; shops: Set<string>; prices: number[]; key: string }[] = []
for (const r of out) {
  if (!r.productKey || r.status === 'NOT VERIFIED') continue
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
    byStatus,
    productGroups: clusters.length,
    comparableGroups: comparisons.length,
  }),
)
for (const c of comparisons.sort((a, b) => b.shops.size - a.shops.size)) {
  console.log(`  ${c.shops.size} shops  ${c.key}  ${Math.min(...c.prices)} - ${Math.max(...c.prices)}`)
}
