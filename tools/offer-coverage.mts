/**
 * How much of the stale filter is actually armed, measured on real pages.
 *
 * The filter has two halves. The offer fingerprint (discount, offer end, struck price)
 * fires only where a shop publishes an offer; the same-URL comparison fires everywhere
 * but needs the same page read twice. This measures the first half by re-reading one
 * product page per shop from the ledger and reading its offer, so the number that goes
 * in a report is counted, not claimed.
 *
 *   npx tsx tools/offer-coverage.mts [ledger.jsonl]
 */
import { readFileSync } from 'node:fs'
import { defaultIo } from '../libs/egypt-price-scraper/src/net.js'
import { offerCoverage, readOffer } from '../libs/egypt-price-scraper/src/offers.js'

const src = process.argv[2] ?? '/downloads/sweep/ledger.jsonl'
const rows = readFileSync(src, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))

const onePerShop = new Map<string, { shop: string; url: string }>()
for (const r of rows) if (r.url && !onePerShop.has(r.shop)) onePerShop.set(r.shop, r)

const measured: { shop: string; offer: ReturnType<typeof readOffer>; url: string }[] = []
for (const r of onePerShop.values()) {
  try {
    const html = await defaultIo.fetchText(r.url)
    measured.push({ shop: r.shop, offer: readOffer(html), url: r.url })
  } catch (e) {
    console.log(`${r.shop.padEnd(11)} refused: ${String((e as Error).message).slice(0, 60)}`)
  }
}
const cov = offerCoverage(measured)
for (const m of measured) {
  const o = m.offer
  console.log(
    `${m.shop.padEnd(11)} discount: ${String(o.discountPct ?? '-').padEnd(4)} ends: ${String(o.endsAt ?? '-').padEnd(12)} struck: ${o.listPrice ?? '-'}`,
  )
}
console.log(
  `stale filter: ${cov.either} of ${cov.shops} shops publish a discount or an offer end (discount ${cov.discount}, end ${cov.endsAt}); the same-URL comparison covers all ${cov.shops}`,
)
