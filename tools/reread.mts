/**
 * Read every product page in the ledger again, and write down what it says now.
 *
 * This does two things at once, and the second is the one that matters. It records the
 * offer (discount, end, struck price) beside the price, which is what arms the offer
 * filter; and it gives every URL a second reading, which is what lets the same-URL
 * comparison run on real data instead of on a test fixture.
 *
 * It does not overwrite the old row. A price that changed is a fact about the shop, and
 * a price that did not is a fact about the ledger, and neither is visible if the old
 * reading is thrown away.
 *
 *   npx tsx tools/reread.mts [ledger.jsonl] [out.jsonl]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { defaultIo } from '../libs/egypt-price-scraper/src/net.js'
import { productFromHtml } from '../libs/egypt-price-scraper/src/confirm.js'

const src = process.argv[2] ?? '/downloads/sweep/ledger.jsonl'
const out = process.argv[3] ?? '/downloads/sweep/reread.jsonl'
const CONCURRENCY = 4

const rows = readFileSync(src, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l))
  // Only rows that were read off a page: a search-page price has no page to re-read.
  .filter((r) => r.url && typeof r.verified === 'string' && r.verified.startsWith('page'))

const results: string[] = []
let same = 0
let changed = 0
let unreadable = 0
let next = 0

const work = async () => {
  while (next < rows.length) {
    const r = rows[next++]
    const at = new Date().toISOString()
    try {
      const page = productFromHtml(await defaultIo.fetchText(r.url))
      if (page.price == null) {
        unreadable++
        results.push(
          JSON.stringify({ at, shop: r.shop, q: r.q, url: r.url, reread: 'no price', oldPrice: r.price }),
        )
        console.log(`${r.shop} ${r.q}: page states no price now (was ${r.price})`)
        continue
      }
      const delta = Math.round((page.price - r.price) * 100) / 100
      if (Math.abs(delta) < 0.02) same++
      else changed++
      results.push(
        JSON.stringify({
          at,
          cat: r.cat,
          q: r.q,
          shop: r.shop,
          price: page.price,
          confirmed: true,
          url: r.url,
          productTitle: page.name ?? r.productTitle,
          stock: page.stock ?? null,
          verified: `page ${page.via}`,
          offer: page.offer,
          note: `re-read; was ${r.price}`,
        }),
      )
      console.log(
        `${r.shop} ${r.q}: ${r.price} -> ${page.price}${delta ? ` (${delta > 0 ? '+' : ''}${delta})` : ''}`,
      )
    } catch (e) {
      unreadable++
      results.push(
        JSON.stringify({
          at,
          shop: r.shop,
          q: r.q,
          url: r.url,
          reread: 'failed',
          error: String((e as Error).message).slice(0, 120),
        }),
      )
      console.log(`${r.shop} ${r.q}: page unreadable (${String((e as Error).message).slice(0, 40)})`)
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, work))
writeFileSync(out, results.join('\n') + '\n')
console.log(`re-read ${rows.length}: same ${same}, changed ${changed}, unreadable ${unreadable} -> ${out}`)
