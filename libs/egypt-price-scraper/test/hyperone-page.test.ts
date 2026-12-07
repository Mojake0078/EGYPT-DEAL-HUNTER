import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hyperoneRow, readHyperonePage } from '../src/shops/hyperone-page.js'

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')

test('HyperOne page: the live price, never the struck one', () => {
  // The real page: 49.95 on sale, 57.5 struck through, Sold Out.
  const read = readHyperonePage(fixture('hyperone-product-soldout.html'))
  assert.equal(read.price, 49.95)
  assert.equal(read.wasPrice, 57.5)
  assert.equal(read.stock, 'out_of_stock')
  assert.equal(read.via, 'price block')
  assert.equal(read.why, null)
})

test('HyperOne page: read before the price painted is no price, not the was price', () => {
  // The state the real page was in a second earlier: price element empty, struck price
  // filled. The only number on the page is 57.5, and it is not what the product costs.
  const read = readHyperonePage(fixture('hyperone-product-early-read.html'))
  assert.equal(read.price, null)
  assert.equal(read.wasPrice, 57.5)
  assert.match(String(read.why), /empty/)
})

test('HyperOne page: a price element that is itself struck through is not a price', () => {
  const html = `<div class="currency text-h-xl"><p class="inline-block line-through" dir="ltr">57.5</p></div><span>Add to Cart</span>`
  const read = readHyperonePage(html)
  assert.equal(read.price, null)
  assert.match(String(read.why), /empty/)
})

test('HyperOne page: two different live prices is not one price', () => {
  const html = `<div class="currency"><p class="inline-block">49.95</p></div><div class="currency"><p class="inline-block">57.50</p></div>`
  const read = readHyperonePage(html)
  assert.equal(read.price, null)
  assert.match(String(read.why), /2 different live prices/)
})

test('HyperOne page: thousands separator and an on-sale product', () => {
  const html = `<div class="currency" data-after-content="EGP"><p class="inline-block" dir="ltr">15,699.00</p></div><button>Add to Cart</button>`
  const read = readHyperonePage(html)
  assert.equal(read.price, 15699)
  assert.equal(read.stock, 'in_stock')
})

test('HyperOne page: no availability line is unknown, never in_stock', () => {
  const read = readHyperonePage(`<div class="currency"><p class="inline-block">99.95</p></div>`)
  assert.equal(read.price, 99.95)
  assert.equal(read.stock, null)
})

test('HyperOne row: page price and page stock agree with the API', () => {
  const page = readHyperonePage(`<div class="currency"><p class="inline-block">219.95</p></div><button>Add to Cart</button>`)
  const row = hyperoneRow({ price: 219.95, stock: 'in_stock' }, page)
  assert.equal(row.status, 'VERIFIED')
  assert.equal(row.price, 219.95)
  assert.equal(row.disagreement, null)
})

test('HyperOne row: the API says in stock, the page says Sold Out, the page wins', () => {
  // Measured on 2026-12-07: GraphQL stock_status IN_STOCK, page "Sold Out". A product
  // nobody can buy is UNAVAILABLE, not VERIFIED and not API ONLY: the price is real.
  const page = readHyperonePage(fixture('hyperone-product-soldout.html'))
  const row = hyperoneRow({ price: 49.95, stock: 'in_stock' }, page)
  assert.equal(row.status, 'UNAVAILABLE')
  assert.equal(row.price, 49.95)
  assert.equal(row.stock, 'out_of_stock')
  assert.match(String(row.disagreement), /page says out_of_stock, API says in_stock/)
})

test('HyperOne row: a page price beats the API price, and says so', () => {
  // Ariel 8kg, measured earlier: API 449.95 IN_STOCK, page 666.95 Sold Out.
  const page = readHyperonePage(`<div class="currency"><p class="inline-block">666.95</p></div><span class="text-text-alert">Sold Out</span>`)
  const row = hyperoneRow({ price: 449.95, stock: 'in_stock' }, page)
  assert.equal(row.price, 666.95)
  assert.equal(row.status, 'UNAVAILABLE')
  assert.match(String(row.disagreement), /page 666.95 vs API 449.95/)
})

test('HyperOne row: no page read keeps the API price and says it is the API alone', () => {
  const row = hyperoneRow({ price: 74.96, stock: 'in_stock' }, null)
  assert.equal(row.status, 'API ONLY')
  assert.equal(row.price, 74.96)
  assert.match(String(row.why), /not read/)
})
