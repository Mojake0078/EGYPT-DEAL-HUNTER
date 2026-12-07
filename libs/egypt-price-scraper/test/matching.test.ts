import { test } from 'node:test'
import assert from 'node:assert/strict'
import { titleMatches, isAccessory, queryTokens, sameModel, latinQuery, filterListings, rankListings } from '../src/matching.js'
import type { Listing } from '../src/types.js'

const L = (title: string, price: number | null, extra: Partial<Listing> = {}): Listing => ({
  source: 'x', store: 'X', title, url: `https://x/${encodeURIComponent(title)}`, storeSearchUrl: null,
  price, rating: null, ratingCount: null, sold: null, image: null, ...extra,
})

test('every query word must appear; codes may be split or joined', () => {
  assert.ok(titleMatches('Philips BHS378 Hair Straightener', 'philips bhs 378'))
  assert.ok(titleMatches('Huawei Watch FIT4 Black', 'huawei watch fit 4'))
  assert.ok(titleMatches('Xiaomi Redmi Note 14 Pro Plus - 12GB RAM - 512GB', 'redmi note 14 pro plus'))
  assert.ok(!titleMatches('Xiaomi Redmi Note 13 Pro', 'redmi note 14 pro'))
  assert.ok(!titleMatches('anything', ''))
})

test('a dearer variant right after the model is another product', () => {
  assert.ok(!titleMatches('Huawei Watch Fit 4 Pro', 'huawei watch fit 4'))
  assert.ok(titleMatches('Huawei Watch Fit 4 Pro', 'huawei watch fit 4 pro'))
  assert.ok(!titleMatches('Apple iPhone 16 Plus 128GB', 'iphone 16'))
  assert.ok(!titleMatches('CMF Watch Pro 2', 'cmf watch pro'))
  // A size after the model isn't a model number.
  assert.ok(titleMatches('Amazfit Bip 6 46 mm Black', 'amazfit bip 6'))
})

test('a bare number belongs to the word before it', () => {
  assert.ok(!titleMatches('Xiaomi Smart Band 9 with 10-day battery', 'xiaomi band 10'))
  assert.ok(titleMatches('Xiaomi Smart Band 10 Black', 'xiaomi band 10'))
})

test('accessories for the product are rejected, included parts are not', () => {
  const toks = queryTokens('airpods pro 2')
  assert.ok(isAccessory('Silicone Case for AirPods Pro 2', toks))
  assert.ok(isAccessory('Compatible with Apple AirPods Pro 2 Strap', toks))
  assert.ok(isAccessory('Replacement Ear Tips for AirPods Pro 2', toks))
  assert.ok(!isAccessory('Apple AirPods Pro 2 with MagSafe Charging Case', toks))
  assert.ok(!titleMatches('AirPods Pro 2 Case Cover - Full Body Protective Silicone Case Compatible with Apple', 'airpods pro 2'))
  assert.ok(titleMatches('Apple AirPods Pro 2 (USB-C) with MagSafe Case', 'airpods pro 2'))
})

test('sizes typed as one word match furniture dimensions', () => {
  assert.ok(titleMatches('MICKE Desk, white, 105x50 cm', 'micke desk 105cm'))
  assert.ok(!titleMatches('MICKE Desk, white, 73x50 cm', 'micke desk 105cm'))
})

test('sameModel ignores storage sizes', () => {
  assert.ok(sameModel('Apple iPhone 16', 'iphone 16 128gb'))
  assert.ok(!sameModel('Apple iPhone 16', 'iphone 16')) // nothing stripped: not a "same model" case
  assert.ok(!sameModel('Apple iPhone 16 Plus', 'iphone 16 128gb'))
})

test('filterListings: matches only, price outliers and duplicates out', () => {
  const ls = [
    L('Apple AirPods Pro 2', 10999),
    L('Apple AirPods Pro 2 USB-C', 11500),
    L('Apple AirPods Pro 2 MagSafe', 10800),
    L('Apple AirPods Pro 2 Clone', 900), // < 35% of the median
    L('Apple AirPods Pro 2', 10999), // same URL+title
    L('Silicone Case for AirPods Pro 2', 150),
    L('Apple AirPods 4', 6000),
  ]
  const out = filterListings(ls, 'airpods pro 2')
  assert.deepEqual(out.map(l => l.price), [10999, 11500, 10800])
  // A quoted price drops listings far from it.
  assert.deepEqual(filterListings([L('Apple AirPods Pro 2', 10999), L('Apple AirPods Pro 2 B', 40000)], 'airpods pro 2', 11000).map(l => l.price), [10999])
  // A custom matcher.
  assert.deepEqual(filterListings(ls, 'airpods pro 2', null, () => true).map(l => l.price), [10999, 11500, 10800, 6000]) // dedupe + outliers still apply
})

test('rankListings: most reviewed first, then cheapest', () => {
  const out = rankListings([L('a', 300), L('b', 100, { ratingCount: 5 }), L('c', 200), L('d', 900, { ratingCount: 50 })])
  assert.deepEqual(out.map(l => l.title), ['d', 'b', 'c', 'a'])
})

import { CASES, MORE_CASES } from './fixtures/matchingCases.js'

test('titleMatches on real shop titles (regression corpus)', () => {
  for (const [q, title, want] of [...CASES, ...MORE_CASES]) assert.equal(titleMatches(title, q), want, `${q} | ${title}`)
})

test('an Arabic query matches the English and Arabic titles of the same product', () => {
  const q = 'Ariel 8 كجم'
  assert.ok(titleMatches('Ariel Automatic Laundry Detergent Powder with Touch of Downy Freshness - 8kg', q))
  assert.ok(titleMatches('مسحوق غسيل أريال أوتوماتيك بلمسة انتعاش داوني - 8 كجم', q))
  assert.ok(titleMatches('Ariel Automatic Detergent Powder Bukhoor 8 KG', q))
  // Another brand, or the same brand in another size, is not the product.
  assert.equal(titleMatches('Persil Automatic Powder Detergent 8KG', q), false)
  assert.equal(titleMatches('Ariel Automatic Powder, Touch of Downy,1 KG', q), false)
})

test('an Arabic query goes to the shops in the words their titles use', () => {
  assert.equal(latinQuery('Ariel 8 كجم'), 'Ariel 8 kg')
  assert.equal(latinQuery('Ariel مسحوق غسيل 8 كجم'), 'Ariel powder detergent 8 kg')
  assert.equal(latinQuery('Ariel 8كجم'), 'Ariel 8 kg')
  // Arabic-Indic digits and the hamza spelling of the brand.
  assert.equal(latinQuery('أريال ٨ كجم'), 'ariel 8 kg')
  assert.equal(latinQuery('Ariel 8kg'), null)
})

test('a capacity in the query is that capacity: a 42L oven is not the 20L one', () => {
  // The wattage 1200 used to satisfy the bare "20" by substring, so a 42L oven
  // passed for a 20L query and could win the headline on price.
  assert.equal(titleMatches('LG Smart Inverter Microwave Oven with Grill, 42L, 1200W', 'LG microwave 20L'), false)
  assert.equal(titleMatches('LG Microwave With Grill MH8265DIS 42L 1200W', 'LG microwave 20L'), false)
  assert.ok(titleMatches('LG NeoChef Microwave Oven 20L', 'LG microwave 20L'))
  assert.ok(titleMatches('LG Microwave Oven, 20 litres, 700W', 'LG microwave 20L'))
  // A model code glued to its letters still matches its spaced form.
  assert.ok(titleMatches('BHS378 Hair Straightener', 'BHS 378'))
})

test('a decimal size is one number: 1.89L is not the 1L asked for', () => {
  // Splitting at the dot used to leave a bare "1", so any decimal size answered "1L".
  assert.equal(titleMatches('Clorox Liquid Bleach 1.89L', 'Clorox bleach 1L'), false)
  assert.equal(titleMatches('Clorox Liquid Bleach 1.89 L', 'Clorox bleach 1L'), false)
  assert.ok(titleMatches('Clorox Bleach 1L Original', 'Clorox bleach 1L'))
  assert.ok(titleMatches('Persil Powder 4.5kg', 'Persil powder 4.5kg'))
  assert.equal(titleMatches('Persil Powder 4.5kg', 'Persil powder 4kg'), false)
})

test('a multi-pack is not the single item', () => {
  assert.equal(titleMatches('Juhayna Full Cream Milk - 1L (Pack of 6)', 'Juhayna milk 1L'), false)
  assert.equal(titleMatches('Clorox Ultimate Laundry Care Trio (Liquid Bleach 1L + Colors Floral 1L', 'Clorox bleach 1L'), false)
  assert.equal(titleMatches('Persil Powder 4.5kg', 'Persil powder 4.5kg'), true)
  assert.ok(titleMatches('Juhayna Full Cream Milk 1L', 'Juhayna milk 1L'))
})

test('a refurbished unit is not the new product', () => {
  assert.equal(titleMatches('Apple Refurbished iPhone 16 128GB Ultramarine 5G', 'iPhone 16 128GB'), false)
  assert.equal(titleMatches('Refurbished Apple iPhone 16 Single SIM, 128GB, 8GB RAM, 5G', 'iPhone 16 128GB'), false)
  assert.ok(titleMatches('Apple iPhone 16 ,128 GB ,8 GB ,5G ,Single SIM - Ultramarine', 'iPhone 16 128GB'))
  assert.ok(titleMatches('Apple Refurbished iPhone 16 128GB', 'refurbished iPhone 16 128GB'))
})

test('Egyptian grocery titles write kilograms as 8K', () => {
  assert.ok(titleMatches('Ariel Bukhoor Automatic Laundry Detergent - 8K', 'Ariel 8kg'))
  assert.ok(titleMatches('Ariel Lavender Automatic Laundry Detergent - 8K', 'Ariel 8 kg'))
  assert.equal(titleMatches('Ariel Downy Automatic Laundry Detergent - 2.5k', 'Ariel 8kg'), false)
})
