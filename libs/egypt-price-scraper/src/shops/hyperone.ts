import { magentoSearch } from './magento.js'
import type { ListingStock, ShopDef, ShopIo } from '../types.js'

const base = 'https://www.hyperone.com.eg/en'
export const hyperone: ShopDef = {
  id: 'hyperone', name: 'Hyper One', domain: 'hyperone.com.eg',
  categories: ['grocery', 'appliances', 'electronics'], mode: 'direct', pricenaName: /hyper\s?one/i,
  searchUrl: q => `${base}/search?q=${encodeURIComponent(q)}`,
  // Nuxt over Magento; the GraphQL host is mcprod (www's /graphql only takes POSTs).
  search: magentoSearch({ id: 'hyperone', name: 'Hyper One' }, { endpoint: 'https://mcprod.hyperone.com.eg/graphql', productBase: base }),
  datacenter: 'yes',
  note: 'Hypermarket: appliances, grooming. Magento GraphQL; its search is loose.',
}

/** HyperOne's own product API: the price a product page draws in the browser. */
export const HYPERONE_GRAPHQL = 'https://mcprod.hyperone.com.eg/graphql'

export interface HyperoneProduct {
  name: string
  sku: string
  price: number | null
  stock: ListingStock
}

/**
 * One product's price and stock, straight from HyperOne's GraphQL. Its product pages
 * render the price client-side, so a plain fetch of a page has no price in it and this is
 * the shop's own answer for that SKU.
 *
 * It is not the page, and the difference is measured. On 7 Dec 2026 the price matched the
 * rendered page on all six products compared, and on an earlier product it did not (Ariel
 * 8kg: 449.95 here, 666.95 on the page). Stock is not evidence at all: the API said
 * IN_STOCK for a product whose page said Sold Out. So a row built from this alone is `API ONLY`; where the page can be
 * read, `src/shops/hyperone-page.ts` reads it and `hyperoneRow` decides between VERIFIED,
 * UNAVAILABLE and API ONLY.
 */
export async function hyperoneProductByUrlKey(urlKey: string, io: ShopIo): Promise<HyperoneProduct | null> {
  const query = `{products(filter:{url_key:{eq:"${urlKey.replace(/["\\]/g, '')}"}}){items{name sku stock_status price_range{minimum_price{final_price{value}}}}}}`
  const body = await io.fetchText(`${HYPERONE_GRAPHQL}?query=${encodeURIComponent(query)}`, 2)
  const item = (JSON.parse(body) as any)?.data?.products?.items?.[0]
  if (!item) return null
  const value = Number(item?.price_range?.minimum_price?.final_price?.value)
  return {
    name: String(item.name ?? ''),
    sku: String(item.sku ?? ''),
    price: Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null,
    stock: item.stock_status === 'IN_STOCK' ? 'in_stock' : item.stock_status === 'OUT_OF_STOCK' ? 'out_of_stock' : null,
  }
}
