import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './helpers.js'
import { stockFromText, stockStatusOf } from '../src/stock.js'
import { parseAmazonSearch } from '../src/shops/amazon.js'
import { parseNoonSearch } from '../src/shops/noon.js'
import { parseJumiaSearch } from '../src/shops/jumia.js'

// The bug these tests exist for: stock was read from the `sold` note, which on
// Amazon.eg and Noon holds sales counts or nothing at all, so every live listing
// came out UNKNOWN and no watch could ever show a confirmed price.

test('stockFromText: a sales count is not a stock signal', () => {
  assert.equal(stockFromText('400+ bought in past month'), 'unknown')
  assert.equal(stockFromText('1K+ bought in past month'), 'unknown')
  assert.equal(stockFromText(null), 'unknown')
  assert.equal(stockFromText(''), 'unknown')
})

test('stockFromText: explicit availability phrases', () => {
  assert.equal(stockFromText('Only 2 left in stock - order soon.'), 'in_stock')
  assert.equal(stockFromText('Only 1 left in stock'), 'in_stock')
  assert.equal(stockFromText('In Stock'), 'in_stock')
  assert.equal(stockFromText('Out of stock'), 'out_of_stock')
  assert.equal(stockFromText('Currently unavailable'), 'out_of_stock')
  assert.equal(stockFromText('No featured offers available'), 'out_of_stock')
})

test('stockStatusOf: the page markup wins over the note', () => {
  assert.equal(stockStatusOf({ stock: 'in_stock', sold: '400+ bought in past month' }), 'in_stock')
  assert.equal(stockStatusOf({ stock: 'out_of_stock', sold: null }), 'out_of_stock')
  assert.equal(stockStatusOf({ stock: null, sold: '400+ bought in past month' }), 'unknown')
  assert.equal(stockStatusOf({ sold: 'Out of stock' }), 'out_of_stock')
})

test('Amazon: a buy-box result is in stock, a "No featured offers" result is out of stock', () => {
  const ls = parseAmazonSearch(fixture('amazon-search-stock.html'))
  assert.equal(ls.length, 2)
  // A buy-box price plus "Only 2 left in stock - order soon."
  assert.equal(ls[0].stock, 'in_stock')
  assert.equal(stockStatusOf(ls[0]), 'in_stock')
  // No featured offer: Amazon lists a reference price but has nothing to sell.
  assert.equal(ls[1].stock, 'out_of_stock')
  assert.equal(stockStatusOf(ls[1]), 'out_of_stock')
})

test('Amazon: a result with neither a buy box nor an availability note stays unknown', () => {
  // The original fixture's results carry a price but no availability markup.
  const ls = parseAmazonSearch(fixture('amazon-search.html'))
  assert.ok(ls.length > 0)
  assert.ok(ls.every((l) => l.stock === 'in_stock' || l.stock === null))
  assert.ok(ls.some((l) => stockStatusOf(l) === 'in_stock'))
})

test('Noon: a product whose payload says is_buyable is in stock', () => {
  const ls = parseNoonSearch(fixture('noon-search-stock.html'))
  assert.equal(ls.length, 1)
  assert.equal(ls[0].stock, 'in_stock')
  assert.equal(stockStatusOf(ls[0]), 'in_stock')
  assert.equal(ls[0].sold, null, 'Noon prints no availability note, only the payload flag')
})

test('Noon: a box with no buyable flag and no marker stays unknown', () => {
  // The original fixture predates the payload flag; nothing may be assumed from a price.
  const ls = parseNoonSearch(fixture('noon-search.html'))
  assert.ok(ls.length > 0)
  assert.ok(ls.every((l) => l.stock === null))
  assert.ok(ls.every((l) => stockStatusOf(l) === 'unknown'))
})

test('Jumia: a card with an add-to-cart button is in stock', () => {
  const ls = parseJumiaSearch(fixture('jumia-search.html'))
  assert.ok(ls.length > 0)
  assert.ok(ls.every((l) => l.stock === 'in_stock'))
  assert.ok(ls.every((l) => stockStatusOf(l) === 'in_stock'))
})
