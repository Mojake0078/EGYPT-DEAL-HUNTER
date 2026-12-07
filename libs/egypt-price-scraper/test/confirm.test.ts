import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productFromHtml, confirmProductPage } from '../src/confirm.js'
import type { ShopIo } from '../src/types.js'

const page = (blocks: string[], meta = '') =>
  `<html><head>${meta}${blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join('')}</head><body><div>8 kg</div></body></html>`

const io = (body: string): ShopIo => ({ fetchText: async () => body })

test('confirm: the page Product offer is the price, whatever else the page shows', () => {
  const html = page([
    '{"@type":"Organization","name":"B.Tech"}',
    '{"@type":"Product","name":"Samsung 43 Inch Smart TV","offers":{"@type":"Offer","price":"16999.00","priceCurrency":"EGP","availability":"https://schema.org/InStock"}}',
  ])
  const p = productFromHtml(html)
  assert.equal(p.price, 16999)
  assert.equal(p.currency, 'EGP')
  assert.equal(p.name, 'Samsung 43 Inch Smart TV')
  assert.equal(p.stock, 'in_stock')
  assert.equal(p.via, 'json-ld')
})

test('confirm: a price meta tag confirms when there is no Product block', () => {
  const html =
    '<html><head><meta property="product:price:amount" content="9225"/><meta property="product:price:currency" content="EGP"/></head><body></body></html>'
  const p = productFromHtml(html)
  assert.equal(p.price, 9225)
  assert.equal(p.currency, 'EGP')
  assert.equal(p.via, 'meta')
})

test('confirm: offers as an array and a priceSpecification both read', () => {
  const arr = page([
    '{"@type":"Product","name":"X","offers":[{"@type":"Offer","price":256},{"@type":"Offer","price":300}]}',
  ])
  assert.equal(productFromHtml(arr).price, 256)
  const spec = page([
    '{"@type":"Product","name":"X","offers":{"@type":"AggregateOffer","priceSpecification":{"price":49.95,"priceCurrency":"EGP"}}}',
  ])
  assert.equal(productFromHtml(spec).price, 49.95)
})

test('confirm: a Product nested inside a graph is still found', () => {
  const html = page([
    '{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"Product","name":"Downy","offers":{"price":99.95}}]}',
  ])
  assert.equal(productFromHtml(html).price, 99.95)
})

test('confirm: out of stock comes from the offer, and a page with no price block has no price', () => {
  const out = page([
    '{"@type":"Product","name":"X","offers":{"price":105,"availability":"https://schema.org/OutOfStock"}}',
  ])
  assert.equal(productFromHtml(out).stock, 'out_of_stock')
  const none = productFromHtml('<html><body>LE 12,999 <span>8,999</span></body></html>')
  assert.equal(none.price, null)
  assert.equal(none.via, null)
})

test('confirm: a broken ld+json block does not lose the good one', () => {
  const html = page(['{not json', '{"@type":"Product","name":"Y","offers":{"price":74.96}}'])
  assert.equal(productFromHtml(html).price, 74.96)
})

test('confirm: the search page price is checked against the page, and the page wins', async () => {
  const html = page(['{"@type":"Product","name":"H&S 400ml","offers":{"price":256}}'])
  const same = await confirmProductPage('https://shop.example/p/1', 256, io(html))
  assert.equal(same.matches, true)
  const diff = await confirmProductPage('https://shop.example/p/1', 248, io(html))
  assert.equal(diff.matches, false)
  assert.equal(diff.price, 256)
  assert.match(diff.why, /states 256/)
})

test('confirm: a page with no price is unconfirmed, never the search page number', async () => {
  const c = await confirmProductPage('https://shop.example/p/1', 248, io('<html><body>248</body></html>'))
  assert.equal(c.matches, false)
  assert.equal(c.price, null)
  assert.match(c.why, /no price of its own/)
})

test('confirm: Amazon has no Product offer, so the buy box is its price block', () => {
  const html = `<html><body>
    <span id="productTitle"> Xiaomi Redmi Note 14 Pro 4G 256GB </span>
    <div id="corePriceDisplay_desktop_feature_div"><span class="a-price"><span class="a-offscreen">EGP 14,249.00</span></span>
      <span class="a-price a-text-price"><span class="a-offscreen">EGP 19,999.00</span></span></div>
    <div id="availability"><span>In Stock</span></div>
    <div id="buyTogether"><span class="a-offscreen">EGP 299.00</span></div>
  </body></html>`
  const p = productFromHtml(html)
  assert.equal(p.price, 14249)
  assert.equal(p.via, 'amazon-buy-box')
  assert.equal(p.stock, 'in_stock')
  assert.match(p.name ?? '', /Redmi Note 14 Pro/)
})

test('confirm: an Amazon page with no buy box has no price, and says out of stock', () => {
  const html =
    '<html><body><span id="productTitle">Ariel 8kg</span><div id="availability"><div>Currently unavailable.</div></div></body></html>'
  const p = productFromHtml(html)
  assert.equal(p.price, null)
  assert.equal(p.stock, 'out_of_stock')
})

test('confirm: a price published in Arabic-Indic digits with the Arabic decimal separator', () => {
  // U+066B is the Arabic decimal separator, not a full stop: read as one it splits
  // ١٢٣٫٥٠ into two numbers, and read as neither the page looks like it has no price.
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    '@type': 'Product',
    name: 'أريل ٨ كجم',
    offers: { '@type': 'Offer', price: '١٢٣٫٥٠', priceCurrency: 'EGP', availability: 'http://schema.org/InStock' },
  })}</script></head><body></body></html>`
  const p = productFromHtml(html)
  assert.equal(p.price, 123.5)
  assert.equal(p.currency, 'EGP')
})

test('confirm: Arabic thousands separator does not become a decimal point', () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    '@type': 'Product',
    name: 'تليفزيون',
    offers: { '@type': 'Offer', price: '١٤٬٢٤٩٫٠٠', priceCurrency: 'EGP' },
  })}</script></head><body></body></html>`
  assert.equal(productFromHtml(html).price, 14249)
})
