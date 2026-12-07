import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyOffer } from '../src/outlier.js'

test('outlier: a marketplace seller at three times the shop price is its own kind', () => {
  const v = classifyOffer({
    title: 'Persil Washing Powder for Automatic Washing Machines - 8 kg',
    price: 2417.94,
    seller: 'Dataflow Creative',
    shopName: 'Noon',
    packCount: 1,
    stock: 'in_stock',
    medianPrice: 523.45,
  })
  assert.equal(v.kind, 'third-party-seller')
  assert.match(v.why, /Dataflow Creative/)
  assert.match(v.shopper, /check delivery, returns and warranty/)
})

test('outlier: the shop itself is not a third-party seller', () => {
  const v = classifyOffer({
    title: 'Persil 8 kg',
    price: 523.45,
    seller: 'noon',
    shopName: 'Noon',
    medianPrice: 523.45,
    stock: 'in_stock',
  })
  assert.equal(v.kind, null)
})

test('outlier: a pack of six is a different pack, with the unit price to compare', () => {
  const v = classifyOffer({
    title: 'Juhayna Full Cream Milk - 1L (Pack of 6)',
    price: 535,
    packCount: 6,
    stock: 'in_stock',
  })
  assert.equal(v.kind, 'different-pack')
  assert.match(v.why, /6 units/)
  assert.match(v.shopper, /divide 535 by 6/)
})

test('outlier: a television with a wall mount is a bundle, not a cheaper television', () => {
  const v = classifyOffer({
    title: 'Samsung 43" Full HD Smart TV 43F6000F + ROCK TV Wall Mount (26-63 Inch) (GIFT) - Black / 43"',
    price: 15200,
    stock: 'in_stock',
  })
  assert.equal(v.kind, 'bundle-with-gift')
  assert.match(v.shopper, /without it/)
})

test('outlier: out of stock beats every other kind, because the price cannot be paid', () => {
  const v = classifyOffer({
    title: 'Ariel Lavender Automatic Laundry Detergent - 8K',
    price: 666.95,
    stock: 'out_of_stock',
  })
  assert.equal(v.kind, 'out-of-stock')
  assert.match(v.shopper, /Nobody can buy it/)
})

test('outlier: a plain offer at the usual price is a fair comparison', () => {
  const v = classifyOffer({
    title: 'Ariel Automatic Powder Lavender 8Kg',
    price: 489.95,
    seller: 'Metro',
    shopName: 'Metro',
    packCount: 1,
    stock: 'in_stock',
    medianPrice: 479.95,
  })
  assert.equal(v.kind, null)
  assert.equal(v.why, '')
})
