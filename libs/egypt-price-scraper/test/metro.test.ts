import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseMetroSearch } from '../src/shops/metro.js'

const html = readFileSync(fileURLToPath(new URL('./fixtures/metro-search.html', import.meta.url)), 'utf8')

test('Metro: product cards give title, price, stock and url', () => {
  const ls = parseMetroSearch(html)
  assert.ok(ls.length >= 2)
  const first = ls[0]
  assert.equal(first.source, 'metro')
  assert.match(first.title, /Ariel/i)
  assert.equal(first.price, 489.95)
  assert.equal(first.sold, 'in stock')
  assert.match(first.url, /^https:\/\/www\.metro-markets\.com\/product\//)
})

test('Metro: the search page\'s brand filter heading is not a product', () => {
  const ls = parseMetroSearch('<div class="product-card card"><h5>Brand</h5><a href="/product/x/1">x</a></div>')
  assert.equal(ls.length, 0)
})
