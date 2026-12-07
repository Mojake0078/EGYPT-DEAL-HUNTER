/**
 * Where the shop's own API and the shop's own page disagree, measured.
 *
 * A price from the shop's API is a real reading of the shop's data, and it is kept in
 * the ledger with its own status. What it is not is the page's price: HyperOne's API
 * answered 449.95 IN_STOCK for an Ariel 8kg the page showed at 666.95 Sold Out. This
 * prints the count of that happening, per row, so the report can say how many API rows
 * disagree with the page instead of implying they all do.
 *
 *   npx tsx tools/api-vs-page.mts [ledger.jsonl]
 */
import { readFileSync } from 'node:fs'
import { defaultIo } from '../libs/egypt-price-scraper/src/net.js'
import { productFromHtml } from '../libs/egypt-price-scraper/src/confirm.js'

const src = process.argv[2] ?? '/downloads/sweep/ledger.jsonl'
const rows = readFileSync(src, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))
  .filter((r) => r.verified === 'api' && r.url)

let agree = 0
let disagree = 0
let unreadable = 0
for (const r of rows) {
  try {
    const page = productFromHtml(await defaultIo.fetchText(r.url))
    if (page.price == null) {
      unreadable++
      console.log(`${r.shop} ${r.q}: API ${r.price}, page states no price`)
      continue
    }
    const same = Math.abs(page.price - r.price) < 0.02
    if (same) agree++
    else disagree++
    console.log(
      `${r.shop} ${r.q}: API ${r.price} / page ${page.price} ${same ? 'agree' : 'DISAGREE'}${page.stock === 'out_of_stock' ? ' (page says sold out)' : ''}`,
    )
  } catch (e) {
    unreadable++
    console.log(
      `${r.shop} ${r.q}: API ${r.price}, page unreadable (${String((e as Error).message).slice(0, 40)})`,
    )
  }
}
console.log(`api rows: ${rows.length}, agree ${agree}, disagree ${disagree}, unreadable ${unreadable}`)
