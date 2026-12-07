import { test } from 'node:test'
import assert from 'node:assert/strict'
import { partitionRows } from '../src/ledger-rows.js'

const metroRow = { shop: 'metro', q: 'Persil powder 2.5kg', price: 199.95, productTitle: null, url: '', confirmed: false }
const goodRow = { shop: 'metro', q: 'Ariel', price: 339.95, productTitle: 'Ariel Automatic Powder Lavender 4.5Kg', url: 'https://www.metro-markets.com/product/x/40419' }

test('ledger rows: a price with no URL is rejected with a reason, not dropped', () => {
  const { accepted, rejected } = partitionRows([metroRow, goodRow])
  assert.equal(accepted.length, 1)
  assert.equal(accepted[0], goodRow)
  assert.equal(rejected.length, 1)
  assert.equal(rejected[0].reason, 'no url')
  assert.equal(rejected[0].shop, 'metro')
  assert.equal(rejected[0].price, 199.95)
  assert.equal(rejected[0].query, 'Persil powder 2.5kg')
})

test('ledger rows: a row with no shop or no title is rejected for that reason', () => {
  const { rejected } = partitionRows([
    { shop: '', price: 10, productTitle: 'x', url: 'https://a/b' },
    { shop: 'noon', price: 10, productTitle: null, url: 'https://a/b' },
  ])
  assert.deepEqual(rejected.map((r) => r.reason), ['no shop', 'no title'])
})

test('ledger rows: every input row is either accepted or rejected, none vanishes', () => {
  const rows = [metroRow, goodRow, { shop: 'noon', price: 1, productTitle: null, url: null }, { shop: 'noon', price: 2, productTitle: 'y', url: 'https://a/b' }]
  const { accepted, rejected } = partitionRows(rows)
  assert.equal(accepted.length + rejected.length, rows.length)
})
