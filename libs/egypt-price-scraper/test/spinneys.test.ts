import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseSpinneysSearch } from '../src/shops/spinneys.js'

const html = readFileSync(fileURLToPath(new URL('./fixtures/spinneys-search.html', import.meta.url)), 'utf8')

test('Spinneys: product cards give title, price and url', () => {
  const ls = parseSpinneysSearch(html)
  assert.ok(ls.length >= 3, `expected at least 3 cards, got ${ls.length}`)
  const first = ls[0]
  assert.equal(first.source, 'spinneys')
  assert.equal(first.store, 'Spinneys')
  assert.match(first.title, /Ariel/i)
  assert.equal(first.price, 274.95)
  assert.match(first.url, /^https:\/\/spinneys-egypt\.com\/en\/product\//)
  assert.ok(ls.every(l => l.price != null && l.price > 0))
})
