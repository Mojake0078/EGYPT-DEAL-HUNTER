import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rayaOffers, rayaOwnOffer } from '../src/shops/raya.js'

// The real answer for one search, 2026-12-07 05:53: one model, three offers, three sellers.
const items = [
  { sku: 'UA43U8000H', price_range: { minimum_price: { final_price: { value: 16999 } } } },
  { sku: 'UA43U8000H-super-m', price_range: { minimum_price: { final_price: { value: 17869 } } } },
  { sku: 'UA43U8000H-Raya Distribution', price_range: { minimum_price: { final_price: { value: 21599 } } } },
  { sku: 'UA43U8000HX', price_range: { minimum_price: { final_price: { value: 1 } } } },
  { sku: 'ARMOR-UA43U8000H-CASE', price_range: { minimum_price: { final_price: { value: 199 } } } },
]

test('raya: one model comes back as one offer per seller, and each price belongs to its seller', () => {
  const offers = rayaOffers(items, 'UA43U8000H')
  assert.deepEqual(
    offers.map((o) => [o.sku, o.seller, o.price]),
    [
      ['UA43U8000H', 'Raya Shop', 16999],
      ['UA43U8000H-super-m', 'super m', 17869],
      ['UA43U8000H-Raya Distribution', 'Raya Distribution', 21599],
    ],
  )
})

test('raya: only the shop’s own SKU is a shop price', () => {
  const offers = rayaOffers(items, 'UA43U8000H')
  assert.deepEqual(
    offers.filter((o) => o.own).map((o) => o.sku),
    ['UA43U8000H'],
  )
  assert.equal(rayaOwnOffer(offers)?.price, 16999)
})

test('raya: a seller’s price is never returned as the shop’s price', () => {
  // The pairing rule: the number a row carries must be the number on the offer whose seller the
  // row names. If Raya itself does not list the model, there is no shop price at all.
  const only = items.filter((i) => i.sku !== 'UA43U8000H')
  assert.equal(rayaOwnOffer(rayaOffers(only, 'UA43U8000H')), null)
})
