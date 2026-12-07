import { test } from 'node:test'
import assert from 'node:assert/strict'
import { partitionRows } from '../src/ledger-rows.js'

const metroRow = {
  shop: 'metro',
  q: 'Persil powder 2.5kg',
  price: 199.95,
  productTitle: null,
  url: '',
  at: '2026-12-06T22:24:46Z',
  confirmed: false,
}
const goodRow = {
  shop: 'metro',
  q: 'Ariel',
  price: 339.95,
  productTitle: 'Ariel Automatic Powder Lavender 4.5Kg',
  url: 'https://www.metro-markets.com/product/x/40419',
  at: '2026-12-06T22:10:00Z',
  verified: 'page json-ld',
}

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

test('ledger rows: a row with no shop, no read time or no title is rejected for that reason', () => {
  const { rejected } = partitionRows([
    { shop: '', price: 10, productTitle: 'x', url: 'https://a/b', at: '2026-12-06T22:10:00Z' },
    { shop: 'noon', price: 10, productTitle: null, url: 'https://a/b', at: '2026-12-06T22:10:00Z' },
    { shop: 'noon', price: 10, productTitle: 'y', url: 'https://a/b', at: null },
  ])
  assert.deepEqual(
    rejected.map((r) => r.reason),
    ['no shop', 'no title', 'no read time'],
  )
})

test('ledger rows: a price with no read time is refused, because nobody can check it', () => {
  const { accepted, rejected } = partitionRows([
    { shop: 'noon', price: 198.25, productTitle: 'Crystal 1.6 L', url: 'https://www.noon.com/x/p/' },
  ])
  assert.equal(accepted.length, 0)
  assert.equal(rejected[0].reason, 'no read time')
  assert.equal(rejected[0].price, 198.25)
})

test('ledger rows: a price not read off a product page is refused, with the reason it is not', () => {
  const base = {
    shop: 'amazon',
    price: 100,
    productTitle: 'Ariel 8kg',
    url: 'https://a/b',
    at: '2026-12-07T02:00:00Z',
  }
  const { accepted, rejected } = partitionRows([
    { ...base, verified: undefined },
    { ...base, verified: 'none' },
    { ...base, verified: 'page adopted' },
    { ...base, verified: 'api' },
    { ...base, verified: 'page json-ld' },
    { ...base, verified: 'api+page' },
  ])
  assert.deepEqual(
    rejected.map((r) => r.reason),
    ['no page read', 'no page read', 'search page only'],
  )
  // The API row is kept: it is a real reading of the shop's own data, marked apart.
  assert.equal(accepted.length, 3)
})

test('ledger rows: every input row is either accepted or rejected, none vanishes', () => {
  const rows = [
    metroRow,
    goodRow,
    { shop: 'noon', price: 1, productTitle: null, url: null },
    {
      shop: 'noon',
      price: 2,
      productTitle: 'y',
      url: 'https://a/b',
      at: '2026-12-06T22:10:00Z',
      verified: 'page json-ld',
    },
  ]
  const { accepted, rejected } = partitionRows(rows)
  assert.equal(accepted.length + rejected.length, rows.length)
})
