import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildComparisons, type LedgerRow } from '../src/comparison.js'

const row = (o: Partial<LedgerRow>): LedgerRow => ({
  product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H',
  url: 'https://example.test/p',
  shop: 'hyperone',
  price: 100,
  status: 'VERIFIED',
  stock: 'in_stock',
  recordedAt: '2026-12-07T04:50:24+02:00',
  outlier: null,
  ...o,
})

test('comparison: the same television at two shops is one comparison', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699 }),
    row({ shop: 'raya', price: 15199, product: 'Samsung U8000H 43 Inch 4K UHD Smart LED TV' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'raya')
  assert.equal(comparisons[0].cheapest.price, 15199)
  assert.equal(comparisons[0].priciest.shop, 'hyperone')
  assert.equal(comparisons[0].difference, 500)
  assert.equal(comparisons[0].differencePct, 3.3)
})

test('comparison: the 43 and the 55 are two products, never one price range', () => {
  // The same model at two sizes. Grouping them by "Samsung U8000H" would report a
  // saving that is only the size difference.
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({ shop: 'raya', price: 15199, product: 'Samsung U8000H 43 Inch 4K UHD Smart LED TV' }),
    row({ shop: 'hyperone', price: 22699, product: 'Samsung Mini LED TV - 55 Inch - Crystal UHD 4K - UA55U8000HGXXP' }),
    row({ shop: 'raya', price: 22129, product: 'Samsung U8000H 55 Inch 4K UHD Smart LED TV' }),
  ])
  assert.equal(comparisons.length, 2)
  const sizes = comparisons.map((c) => c.size).sort()
  assert.deepEqual(sizes, ['43inch', '55inch'])
  for (const c of comparisons) assert.equal(c.shopCount, 2)
})

test('comparison: a product nobody can buy is not the cheapest one', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 49.95, product: 'Domty Plus Istanbolly Cheese - 500g', stock: 'out_of_stock' }),
    row({ shop: 'metro', price: 54.95, product: 'Domty Plus Istanbolly Cheese - 500g' }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'not for sale' && e.shop === 'hyperone'), true)
})

test('comparison: only a page-confirmed price is compared', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 99.95, status: 'PARTIALLY VERIFIED' }),
    row({ shop: 'metro', price: 104.95, product: 'Juhayna Lactose Free Full Cream Milk 1L' }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'not verified' && e.detail === 'PARTIALLY VERIFIED'), true)
})

test('comparison: one shop is not a comparison, and says so', () => {
  const { comparisons, excluded } = buildComparisons([row({ shop: 'noon', seller: 'noon', price: 99.7 })])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded[0].reason, 'only one shop')
})

test('comparison: a marketplace asking price is not the shop price', () => {
  const { excluded } = buildComparisons([
    row({ shop: 'noon', seller: 'noon', price: 2417.94, outlier: { kind: 'third-party-seller' } }),
    row({ shop: 'metro', price: 199.95, product: 'Persil washing powder' }),
  ])
  assert.equal(excluded.some((e) => e.reason === 'outlier' && e.detail === 'third-party-seller'), true)
})

test('comparison: one shop listing the product twice takes one place, at its lower price', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', seller: 'noon', price: 17684, product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'noon', seller: 'noon', price: 18999, product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].shopCount, 2)
  assert.equal(comparisons[0].priciest.price, 17684)
})

test('comparison: a clean pair carries no note', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({ shop: 'noon', seller: 'noon', price: 17684, product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
  ])
  assert.equal(comparisons[0].note, null)
})

test('comparison: the same model written with a regional suffix says so', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', seller: 'noon', price: 21650, product: '55-inch Crystal UHD Smart TV U8000H UA55U8000HUXEG black' }),
    row({ shop: 'hyperone', price: 22699, product: 'Samsung Mini LED TV - 55 Inch - UA55U8000HGXXP' }),
  ])
  assert.match(String(comparisons[0].note), /differ only in their suffix/)
})

test('comparison: a dearer price more than double the cheapest is not quoted as a saving', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'amazon', seller: 'Amazon.eg', price: 779.98, product: 'Persil Washing Powder for Automatic Washing Machines - 8 kg' }),
    row({ shop: 'noon', seller: 'noon', price: 2417.94, product: 'Persil Washing Powder for Automatic Washing Machines - 8 kg' }),
  ])
  assert.match(String(comparisons[0].note), /more than double/)
})

test('comparison: a marketplace seller is named beside the price, not hidden', () => {
  // The 12.6% "saving" on this television was HyperOne against a seller called Super M,
  // not against Noon. The row is kept and the seller travels with the number.
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', price: 17684, seller: 'Super M', product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.seller, null)
  assert.equal(comparisons[0].priciest.shop, 'noon')
  assert.equal(comparisons[0].priciest.seller, 'Super M')
})

test('comparison: the shop selling its own stock on its own marketplace is the shop', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', price: 17684, seller: 'noon', product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'hyperone')
})

test('comparison: a marketplace price with no seller read is not compared', () => {
  const { excluded } = buildComparisons([
    row({ shop: 'amazon', price: 190, seller: null, product: 'Downy fabric softener with valley dew scent - 1 L' }),
    row({ shop: 'spinneys', price: 99.95, seller: null, product: 'Downy Fabric Softener Valley Dew, 1 L' }),
  ])
  assert.equal(excluded.some((e) => e.reason === 'seller unknown' && e.shop === 'amazon'), true)
})

test('comparison: a first-party shop needs no seller line', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'spinneys', price: 99.95, seller: null, product: 'Downy Fabric Softener Valley Dew, 1 L' }),
    row({ shop: 'hyperone', price: 99.96, seller: null, product: 'Downy Valley Dew Fabric Softener - 1L' }),
  ])
  assert.equal(comparisons.length, 1)
})

test('comparison: a marketplace seller against a shop is labelled as such', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', price: 17684, seller: 'Super M', product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({ shop: 'spinneys', price: 99.95, product: 'Downy Fabric Softener Valley Dew, 1 L' }),
    row({ shop: 'metro', price: 112.95, product: 'Downy Fabric Softener Valley Dew -1l' }),
  ])
  const tv = comparisons.find((c) => /samsung/i.test(c.product))
  const softener = comparisons.find((c) => /downy/i.test(c.product))
  assert.equal(tv?.kind, 'shop vs marketplace seller')
  assert.equal(softener?.kind, 'shop vs shop')
})

test('comparison: a price from the shop own API compares, and says so', () => {
  // Seoudi's storefront gates product pages behind a delivery area, so its price comes
  // from its own GraphQL. That is still Seoudi's price for the same pack: it compares,
  // and the row carries fromApi so nobody reads it as a page read.
  const { comparisons } = buildComparisons([
    row({ shop: 'kheirzaman', price: 155.75, product: 'Crystal Sunflower Oil - 1.6l', status: 'VERIFIED' }),
    row({ shop: 'seoudi', price: 195.75, product: 'Crystal Sunflower Oil - 1.6 Liter', status: 'API ONLY' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'kheirzaman')
  assert.equal(comparisons[0].cheapest.fromApi, false)
  assert.equal(comparisons[0].priciest.shop, 'seoudi')
  assert.equal(comparisons[0].priciest.fromApi, true)
  assert.equal(comparisons[0].difference, 40)
})

test('comparison: a partially verified price still compares with nothing', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'kheirzaman', price: 155.75, product: 'Crystal Sunflower Oil - 1.6l' }),
    row({ shop: 'seoudi', price: 195.75, product: 'Crystal Sunflower Oil - 1.6 Liter', status: 'PARTIALLY VERIFIED' }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'not verified' && e.detail === 'PARTIALLY VERIFIED'), true)
})

test('comparison: two pack sizes of one grocery product never compare', () => {
  // Ariel Lavender powder at 8 kg and at 4.5 kg is not a saving, it is a smaller box.
  const { comparisons } = buildComparisons([
    row({ shop: 'spinneys', price: 479.95, product: 'Ariel Automatic Laundry Powder Lavender, 8 kg' }),
    row({ shop: 'seoudi', price: 364.95, product: 'Ariel Automatic Powder Detergent, Lavender - 4.5 kg', status: 'API ONLY' }),
  ])
  assert.equal(comparisons.length, 0)
})

test('comparison: a pack of two is not the single pack', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'carrefour', price: 479.99, product: 'Ariel Automatic Laundry Powder Detergent with Lavender Scent - 8 Kg' }),
    row({ shop: 'noon', price: 412.95, product: 'Ariel Automatic Powder Detergent - 4.5 kg + 350 ml, Pack of 2', status: 'API ONLY' }),
  ])
  assert.equal(comparisons.length, 0)
})

test('comparison: noon Grocery on noon is the shop, not a marketplace seller', () => {
  // The shop's own grocery arm is noon. Marking it as a third-party seller would tell a
  // reader that Noon's price is somebody else's asking price.
  const { comparisons } = buildComparisons([
    row({ shop: 'kheirzaman', price: 155.75, product: 'Crystal Sunflower Oil - 1.6l' }),
    row({
      shop: 'noon',
      price: 211.1,
      product: 'Crystal Sunflower Oil 1.6Liters',
      seller: 'noon Grocery',
    }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].kind, 'shop vs shop')
})

test('comparison: a real third-party seller keeps the marketplace mark', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({
      shop: 'noon',
      price: 17684,
      product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H',
      seller: 'Super M',
    }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].kind, 'shop vs marketplace seller')
})
