import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hyperoneProductByUrlKey } from '../src/shops/hyperone.js'
import type { ShopIo } from '../src/types.js'

const io = (body: string): ShopIo => ({ fetchText: async () => body })

test('HyperOne: a product price comes from its own GraphQL, not the page', async () => {
  const body = JSON.stringify({
    data: { products: { items: [{ name: 'Downy Valley Dew Fabric Softener - 1L', sku: '5413149637924', stock_status: 'IN_STOCK', price_range: { minimum_price: { final_price: { value: 99.955201 } } } }] } },
  })
  const p = await hyperoneProductByUrlKey('1-5413149637924', io(body))
  assert.equal(p?.price, 99.96)
  assert.equal(p?.stock, 'in_stock')
  assert.equal(p?.sku, '5413149637924')
})

test('HyperOne: no product is no product, never a guessed price', async () => {
  assert.equal(await hyperoneProductByUrlKey('missing', io('{"data":{"products":{"items":[]}}}')), null)
})
