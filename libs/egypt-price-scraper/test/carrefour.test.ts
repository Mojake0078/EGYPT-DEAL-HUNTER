import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCarrefourSearch, rankByQuery, carrefour } from '../src/shops/carrefour.js'
import { BlockedError } from '../src/net.js'
import type { ShopIo } from '../src/types.js'

/** A Carrefour search page: results are client-rendered, so only the links are in the HTML. */
const SEARCH = `<html><head><title>Shop ariel Online | Carrefour Egypt</title>
  <meta name="description" content="Buy ariel online from Carrefour Egypt with home delivery">
  </head><body><nav class="breadcrumbs"><a href="/mafegy/en/">Home</a> / <a href="/mafegy/en/search?keyword=ariel">Search</a></nav>
  <div class="product-grid">
  <a href="/mafegy/en/ariel-detergent-powder-lavender8kg/p/627339">Ariel</a>
  <a href="/mafegy/en/ariel-detergent-powder-downy8kg/p/627338">Ariel</a>
  <a href="/mafegy/en/fairy-dishwashing-bulk-lemon-2l/p/624678">Fairy</a>
  <a href="/mafegy/en/ariel-detergent-powder-lavender8kg/p/627339">duplicate</a>
</div></body></html>`

/** A Carrefour product page: the price is in the schema.org Product offer, as on the live site. */
const productPage = (name: string, price: string) =>
  `<html><head><script type="application/ld+json">{"@context":"https://schema.org/","@type":"Product","name":"${name}","sku":"1","offers":{"@type":"Offer","priceCurrency":"EGP","price":"${price}","availability":"https://schema.org/InStock"}}</script></head><body>24% OFF</body></html>`

test('carrefour: the search page is read as an index of product pages, duplicates dropped', () => {
  const links = parseCarrefourSearch(SEARCH)
  assert.equal(links.length, 3)
  assert.deepEqual(
    links.map((l) => l.url),
    [
      'https://www.carrefouregypt.com/mafegy/en/ariel-detergent-powder-lavender8kg/p/627339',
      'https://www.carrefouregypt.com/mafegy/en/ariel-detergent-powder-downy8kg/p/627338',
      'https://www.carrefouregypt.com/mafegy/en/fairy-dishwashing-bulk-lemon-2l/p/624678',
    ],
  )
})

test('carrefour: the links that name the query are read first, so the right size is found', () => {
  const links = parseCarrefourSearch(
    `<a href="/mafegy/en/fairy-dishwashing-lemon420ml/p/575773">a</a>
     <a href="/mafegy/en/fairy-dishwashing-orgnl-620m/p/577813">b</a>
     <a href="/mafegy/en/fairy-dishwashing-bulk-lemon-2l/p/624678">c</a>`,
  )
  // Carrefour lists every size; the 2 L is third on the page and first by slug.
  assert.equal(rankByQuery(links, 'fairy 2l')[0].url.endsWith('/p/624678'), true)
  assert.equal(rankByQuery(links, 'fairy 420')[0].url.endsWith('/p/575773'), true)
})

test('carrefour: each price comes off the product page, not the search page', async () => {
  const pages: Record<string, string> = {
    'https://www.carrefouregypt.com/mafegy/en/ariel-detergent-powder-lavender8kg/p/627339': productPage(
      'Ariel Automatic Laundry Powder Detergent with Lavendar Scent - 8 Kg',
      '479.99',
    ),
    'https://www.carrefouregypt.com/mafegy/en/ariel-detergent-powder-downy8kg/p/627338': productPage(
      'Ariel Automatic Powder Downy - 8 Kg',
      '499.99',
    ),
    'https://www.carrefouregypt.com/mafegy/en/fairy-dishwashing-bulk-lemon-2l/p/624678': productPage(
      'Fairy Liquid Dishwashing - 2 Liter - Lemon Scent',
      '304.99',
    ),
  }
  const io: ShopIo = {
    async fetchText(url) {
      if (url.includes('/search?')) return SEARCH
      const page = pages[url]
      if (!page) throw new Error(`no page for ${url}`)
      return page
    },
  }
  const listings = await carrefour.search!('ariel 8kg', io)
  assert.equal(listings.length, 3)
  assert.deepEqual(
    listings.map((l) => l.price),
    [479.99, 499.99, 304.99],
  )
  assert.equal(listings[0].source, 'carrefour')
  assert.match(listings[0].title, /Ariel Automatic Laundry Powder/)
  assert.equal(listings[0].stock, 'in_stock')
})

test('carrefour: a page with no text is a block, not an empty search', async () => {
  const io: ShopIo = { fetchText: async () => '<!DOCTYPE html>\n<html>\n<body>\n<p></p>\n</body>\n</html>' }
  await assert.rejects(carrefour.search!('ariel 8kg', io), (e: unknown) => {
    assert.ok(e instanceof BlockedError, `expected BlockedError, got ${String(e)}`)
    assert.match((e as Error).message, /empty page/)
    return true
  })
})
