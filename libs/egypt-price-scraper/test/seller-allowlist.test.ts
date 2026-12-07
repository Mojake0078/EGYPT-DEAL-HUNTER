import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  REVIEWED_MARKETPLACE_SELLERS,
  SHOP_TRADING_NAMES,
  type LedgerRow,
} from '../src/comparison.js'

/**
 * The guard, not the rule: every seller string that has appeared in the ledger must have been
 * looked at. A shop's own names are on its allowlist; everyone else is on the reviewed list of
 * strangers. A new string fails this test until somebody classifies it, which is the whole point:
 * a seller is a stranger until a list says otherwise, and a name that looks like the shop is not
 * a list.
 */
const LEDGER = fileURLToPath(new URL('../../../data/ledger.jsonl', import.meta.url))

test('every seller string in the ledger has been classified on purpose', () => {
  const rows = readFileSync(LEDGER, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as LedgerRow)
  const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
  const unclassified = [
    ...new Set(
      rows
        .filter((r) => r.seller)
        .map((r) => `${r.shop}\t${r.seller}`)
        .filter((pair) => {
          const [shop, seller] = pair.split('\t')
          const own = (SHOP_TRADING_NAMES[shop] ?? []).some((n) => key(n) === key(seller))
          return !own && !REVIEWED_MARKETPLACE_SELLERS.has(seller.toLowerCase())
        }),
    ),
  ]
  assert.deepEqual(
    unclassified,
    [],
    `unclassified seller strings (add each to a shop's trading names with evidence, or to REVIEWED_MARKETPLACE_SELLERS): ${unclassified.join(', ')}`,
  )
})

test('a name that contains the shop is not the shop', () => {
  // "Rayashop Mobile" carries Raya's name and sells on Raya. It is still a seller account.
  const rayaOwn = SHOP_TRADING_NAMES.raya.map((n) => n.toLowerCase())
  assert.equal(rayaOwn.includes('rayashop mobile'), false)
  assert.equal(rayaOwn.includes('raya shop'), true)
})
