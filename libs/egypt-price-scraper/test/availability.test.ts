import { test } from 'node:test'
import assert from 'node:assert/strict'
import { availabilityFromText, isBuyableNow, notBuyableReason, toAvailability } from '../src/availability.js'

test("availability: the page's own words become a state", () => {
  assert.equal(availabilityFromText('Currently unavailable.'), 'out_of_stock')
  assert.equal(availabilityFromText('Only 2 left in stock - order soon.'), 'low_stock')
  assert.equal(availabilityFromText('Add to Cart'), 'in_stock')
  assert.equal(availabilityFromText('This item has been discontinued'), 'discontinued')
  assert.equal(availabilityFromText('Pre-order now, ships 12 Jan'), 'pre_order')
  assert.equal(availabilityFromText('غير متوفر'), 'out_of_stock')
  assert.equal(availabilityFromText(''), 'unknown')
})

test('availability: a price you cannot pay today is not a comparison price', () => {
  assert.equal(isBuyableNow('in_stock'), true)
  assert.equal(isBuyableNow('low_stock'), true)
  for (const s of ['out_of_stock', 'discontinued', 'pre_order', 'back_order', 'special_order'] as const) {
    assert.equal(isBuyableNow(s), false, s)
    assert.match(notBuyableReason(s), /\w/)
  }
})

test('availability: unknown markup is unknown, never available', () => {
  assert.equal(toAvailability(null), 'unknown')
  assert.equal(isBuyableNow(toAvailability(null)), true, 'unknown is not a reason to hide a price')
})
