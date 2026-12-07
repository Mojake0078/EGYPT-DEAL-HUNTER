import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ageHours,
  emptyOffer,
  endedBeforeRead,
  markStaleReads,
  offerCoverage,
  readOffer,
  staleReason,
  STALE_AFTER_HOURS,
} from '../src/offers.js'

/** Carrefour's Ariel 8kg page, read at 04:24 on 7 Dec: 24% off, ends in 5 days, 634.50 struck. */
const CARREFOUR_NOW = `<div><span class="">24% OFF</span></div>
  <strong style="color:#EE2527">Ends in 5 days</strong>
  <div class="text-gray-600 line-through">EGP<!-- --> <!-- -->634.50</div>
  <div class="font-bold">EGP<!-- --> <!-- -->479.99</div>`

/** The same URL read at 02:06 the same night: 20% off, ends in 2 days, 634.99 struck. */
const CARREFOUR_STALE = `<div><span class="">20% OFF</span></div>
  <strong style="color:#EE2527">Ends in 2 days</strong>
  <div class="text-gray-600 line-through">EGP<!-- --> <!-- -->634.99</div>`

const NOON_LD = `<script type="application/ld+json">{"@type":"Product","name":"Crystal","offers":{"@type":"Offer","price":"211.10","priceCurrency":"EGP","priceValidUntil":"2026-12-06"}}</script>`

test('offers: the discount, the end and the struck price are read off the page text', () => {
  const o = readOffer(CARREFOUR_NOW, 479.99)
  assert.equal(o.price, 479.99)
  assert.equal(o.discountPct, 24)
  assert.equal(o.endsAt, 'in 5 days')
  assert.equal(o.listPrice, 634.5)
})

test('offers: a schema.org end date is preferred over the page words, and its price is used', () => {
  const o = readOffer(NOON_LD)
  assert.equal(o.price, 211.1)
  assert.equal(o.endsAt, '2026-12-06')
  assert.equal(o.discountPct, null)
})

test('offers: two reads of one page that disagree on the offer are the stale signal', () => {
  const before = readOffer(CARREFOUR_STALE, 509.99)
  const now = readOffer(CARREFOUR_NOW, 479.99)
  assert.match(staleReason(before, now)!, /20% off before and 24% off now/)
  assert.match(staleReason(now, before)!, /24% off before and 20% off now/)
})

test('offers: an identical offer is not stale, and a missing field is not evidence of change', () => {
  const a = readOffer(CARREFOUR_NOW, 479.99)
  assert.equal(staleReason(a, { ...a }), null)
  // One read saw no percentage: nothing can be concluded from the percentage.
  assert.equal(staleReason({ ...a, discountPct: null }, a), null)
  assert.equal(staleReason(emptyOffer(10), emptyOffer(20)), null)
})

test('offers: the same URL read twice, saying different offers, keeps the newest and rejects the older', () => {
  const url = 'https://www.carrefouregypt.com/mafegy/en/ariel-detergent-powder-lavender8kg/p/627339'
  const old = {
    url,
    at: '2026-12-07T02:06:56Z',
    shop: 'carrefour',
    price: 509.99,
    offer: readOffer(CARREFOUR_STALE, 509.99),
  }
  const now = {
    url,
    at: '2026-12-07T04:24:00Z',
    shop: 'carrefour',
    price: 479.99,
    offer: readOffer(CARREFOUR_NOW, 479.99),
  }
  const other = {
    url: 'https://www.metro-markets.com/product/x/40419',
    at: '2026-12-07T02:10:00Z',
    shop: 'metro',
    price: 489.95,
    offer: emptyOffer(489.95),
  }
  const { fresh, stale } = markStaleReads([old, now, other])
  assert.equal(stale.length, 1)
  assert.equal(stale[0].kind, 'stale')
  assert.equal(stale[0].row.price, 509.99)
  assert.match(stale[0].why, /20% off before and 24% off now/)
  assert.deepEqual(
    fresh.map((r) => r.price),
    [479.99, 489.95],
  )
})

test('offers: the older of two agreeing reads is dropped as superseded, not kept twice', () => {
  const url = 'https://www.metro-markets.com/product/x/40419'
  const offer = readOffer(CARREFOUR_NOW, 489.95)
  const old = { url, at: '2026-12-07T02:10:00Z', shop: 'metro', price: 489.95, offer }
  const now = { url, at: '2026-12-07T04:30:00Z', shop: 'metro', price: 489.95, offer }
  const { fresh, stale } = markStaleReads([old, now])
  assert.equal(fresh.length, 1)
  assert.equal(fresh[0].at, '2026-12-07T04:30:00Z')
  assert.equal(stale.length, 1)
  assert.equal(stale[0].kind, 'superseded')
})

test('offers: age is the fallback for shops that publish no offer at all', () => {
  const now = new Date('2026-12-07T10:00:00Z')
  assert.equal(ageHours('2026-12-07T04:00:00Z', now), 6)
  assert.ok(ageHours('2026-12-07T02:00:00Z', now)! > STALE_AFTER_HOURS)
  assert.equal(ageHours(null, now), null)
  assert.equal(ageHours('not a time', now), null)
})

test('offers: an offer whose end date had already passed when it was read is expired', () => {
  const noon = readOffer(NOON_LD)
  // Noon's own offer ended at 23:59Z; this read is at 02:32Z the next day.
  assert.equal(endedBeforeRead(noon, '2026-12-07T02:32:00Z'), true)
  assert.equal(endedBeforeRead(noon, '2026-12-06T20:00:00Z'), false)
  // "in 5 days" is not a date, so nothing can be concluded from it.
  assert.equal(endedBeforeRead({ ...noon, endsAt: 'in 5 days' }, '2026-12-07T02:32:00Z'), false)
  assert.equal(endedBeforeRead(noon, null), false)
  assert.equal(endedBeforeRead(emptyOffer(10), '2026-12-07T02:32:00Z'), false)
})

test('offers: the coverage of the filter is measured, not claimed', () => {
  const cov = offerCoverage([
    { shop: 'carrefour', offer: readOffer(CARREFOUR_NOW, 479.99) },
    { shop: 'noon', offer: readOffer(NOON_LD) },
    { shop: 'metro', offer: emptyOffer(489.95) },
  ])
  assert.deepEqual(cov, { shops: 3, discount: 1, endsAt: 2, either: 2 })
})
