import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSeoudiProduct, seoudiProductByUrlKey } from '../src/shops/seoudi.js'
import { shopById } from '../src/shops/index.js'

// A real answer from Seoudi's GraphQL for the Ariel 8 kg pack, read 7 Dec 2026.
const ARIEL = JSON.stringify({
  data: {
    products: {
      items: [
        {
          name: 'Ariel Automatic Powder Detergent, Lavender - 8 Kg',
          sku: '6221030015101',
          stock_status: 'IN_STOCK',
          price_range: { minimum_price: { final_price: { value: 479.95 } } },
        },
      ],
    },
  },
})

test('Seoudi: a GraphQL item becomes the price and stock the shop states', () => {
  const p = parseSeoudiProduct(ARIEL)
  assert.equal(p?.price, 479.95)
  assert.equal(p?.stock, 'in_stock')
  assert.match(p?.name ?? '', /8 Kg/)
})

test('Seoudi: an out-of-stock item keeps its price and says it is out of stock', () => {
  const p = parseSeoudiProduct(
    JSON.stringify({
      data: { products: { items: [{ name: 'X', sku: '1', stock_status: 'OUT_OF_STOCK', price_range: { minimum_price: { final_price: { value: 12 } } } }] } },
    }),
  )
  assert.equal(p?.price, 12)
  assert.equal(p?.stock, 'out_of_stock')
})

test('Seoudi: no item is null, not a zero price', () => {
  assert.equal(parseSeoudiProduct(JSON.stringify({ data: { products: { items: [] } } })), null)
})

test('Seoudi: the product lookup quotes the url_key and reads the first item', async () => {
  const seen: string[] = []
  const io = {
    async fetchText(url: string) {
      seen.push(url)
      return ARIEL
    },
  } as never
  const p = await seoudiProductByUrlKey('ariel-automatic-powder-detergent-lavender-8-kg', io)
  assert.equal(p?.price, 479.95)
  assert.match(seen[0] ?? '', /mcprod\.seoudisupermarket\.com\/graphql\?query=/)
  assert.match(decodeURIComponent(seen[0] ?? ''), /url_key:\{eq:"ariel-automatic-powder-detergent-lavender-8-kg"\}/)
})

test('Seoudi: registered as a grocery shop with its own search', () => {
  const s = shopById('seoudi')
  assert.equal(s?.name, 'Seoudi')
  assert.deepEqual(s?.categories, ['grocery'])
  assert.equal(typeof s?.search, 'function')
})
