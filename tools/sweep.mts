/**
 * Sweep queries through the shops and write down what came back.
 *
 * Two files, because a price and an answer are different evidence:
 *   ledger.jsonl   one row per shop per query - price, product URL, and the time it was read
 *   sources.jsonl  one line per query - which shops answered, which were blocked, which failed
 *
 * The second file is not bookkeeping. A shop that blocks us produces no rows, so
 * without its line in sources.jsonl it leaves the ledger looking like a shop that had
 * nothing to sell. build-ledger reads this file and names every shop that did not
 * answer, blocked ones first.
 *
 * Rows are written with `confirmed: false`: a search-result price is a lead, and the
 * confirmation step is what turns it into a price (see confirm.ts).
 *
 *   npx tsx tools/sweep.mts --out /downloads/sweep --cat grocery "persil 2.5kg" "ariel 4.5kg"
 */
import { appendFileSync, mkdirSync } from 'node:fs'
import { searchAll } from '../libs/egypt-price-scraper/src/search.js'

const argv = process.argv.slice(2)
const flag = (name: string, fallback: string) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}
const out = flag('out', '/downloads/sweep')
const cat = flag('cat', 'grocery')
const shops = flag('shops', 'spinneys,hyperone,metro,noon,amazon,jumia,carrefour,btech,raya')
  .split(',')
  .filter(Boolean)
const queries = argv.filter(
  // A word right after a flag is that flag's value, not a query.
  (a, i) => !a.startsWith('--') && !['out', 'cat', 'shops'].includes((argv[i - 1] ?? '').replace(/^--/, '')),
)
if (!queries.length) throw new Error('give at least one query')

mkdirSync(out, { recursive: true })
const ledger = `${out}/ledger.jsonl`
const sources = `${out}/sources.jsonl`

for (const q of queries) {
  const at = new Date().toISOString()
  const res = await searchAll(q, { shops, timeoutMs: 25_000, concurrency: 5, pricena: false })
  // The cheapest matching listing per shop: a shop's own alternatives are not other shops.
  const best = new Map<string, (typeof res.listings)[number]>()
  for (const l of res.listings) {
    const cur = best.get(l.source)
    if (!cur || (l.price ?? Infinity) < (cur.price ?? Infinity)) best.set(l.source, l)
  }
  for (const l of best.values()) {
    appendFileSync(
      ledger,
      JSON.stringify({
        at,
        cat,
        q,
        shop: l.source,
        price: l.price,
        confirmed: false,
        url: l.url,
        productTitle: l.title,
        stock: l.stock ?? null,
        seller: (l as { seller?: string | null }).seller ?? null,
      }) + '\n',
    )
  }
  appendFileSync(sources, JSON.stringify({ q, at, sources: res.sources }) + '\n')
  const line = res.sources.map((s) => `${s.source}:${s.status}`).join(' ')
  console.log(`${q} -> ${res.listings.length} listings | ${line}`)
}
