/**
 * The short list: one product, the cheapest shop, the dearest shop, the difference.
 *
 * `build-ledger.mts` writes the evidence, one row per shop per product. This reads it and
 * answers the question a person actually asks. Everything it leaves out is printed with a
 * reason, because a comparison that is silently missing a shop reads as a complete one.
 *
 *   npx tsx tools/compare.mts                 # data/ledger.jsonl -> data/comparisons.jsonl
 *   npx tsx tools/compare.mts path/to/ledger.jsonl
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { buildComparisons, type LedgerRow } from '../libs/egypt-price-scraper/src/comparison.js'

const SRC = process.argv[2] ?? 'data/ledger.jsonl'
const OUT = process.argv[3] ?? 'data/comparisons.jsonl'
const MD = process.argv[4] ?? 'data/comparisons.md'

const rows = readFileSync(SRC, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l) as LedgerRow)

const { comparisons, excluded } = buildComparisons(rows)
writeFileSync(OUT, comparisons.map((c) => JSON.stringify(c)).join('\n') + (comparisons.length ? '\n' : ''))

const money = (n: number) => n.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const SHOP: Record<string, string> = {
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
  carrefour: 'Carrefour',
  twob: '2B',
}
const name = (s: string) => SHOP[s] ?? s

const lines = [
  '| المنتج | الأرخص | الأغلى | الفرق |',
  '|---|---|---|---|',
  ...comparisons.map(
    (c) =>
      `| ${c.product} | ${name(c.cheapest.shop)} ${money(c.cheapest.price)} | ${name(c.priciest.shop)} ${money(c.priciest.price)} | ${money(c.difference)} (${c.differencePct}%) |`,
  ),
]
const flagged = comparisons.filter((c) => c.note)
writeFileSync(
  MD,
  [
    '# مقارنة الأسعار',
    '',
    `${comparisons.length} منتج عند أكتر من محل، من ${rows.length} صف في الليدجر. الفرق = الأغلى ناقص الأرخص، والنسبة منه للأرخص.`,
    '',
    lines.join('\n'),
    ...(flagged.length
      ? [
          '',
          '**مش محسوبة كتوفير قبل ما تتراجع:**',
          ...flagged.map((c) => `- ${c.product.slice(0, 60)} — ${c.note}`),
        ]
      : []),
    '',
  ].join('\n'),
)

console.log(lines.join('\n'))
const byReason = excluded.reduce<Record<string, number>>(
  (m, e) => ({ ...m, [e.reason]: (m[e.reason] ?? 0) + 1 }),
  {},
)
console.log('')
console.log(
  JSON.stringify({
    comparisons: comparisons.length,
    rows: rows.length,
    excluded: byReason,
    biggestSaving: comparisons[0]
      ? `${comparisons[0].product.slice(0, 40)}: ${comparisons[0].cheapest.shop} ${comparisons[0].cheapest.price} vs ${comparisons[0].priciest.shop} ${comparisons[0].priciest.price}`
      : null,
  }),
)
