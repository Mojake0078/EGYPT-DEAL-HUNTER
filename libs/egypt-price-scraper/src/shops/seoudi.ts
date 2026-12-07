import { magentoSearch } from './magento.js'
import type { ListingStock, ShopDef, ShopIo } from '../types.js'

const base = 'https://seoudisupermarket.com/en'

/**
 * Seoudi Supermarket: a grocery chain with its own stock, read through its own Magento API.
 *
 * Its product pages are a Nuxt shell with no price in the HTML, and the storefront asks for a
 * delivery city/area/district before it will show a product at all, so a plain fetch gets a
 * page with nothing in it. The GraphQL host is what the page itself calls; `seoudiProductByUrlKey`
 * is that answer for one product, and a row built from it is `API ONLY` for the same reason
 * HyperOne's is: the shop's data is not the shop's page.
 */
export const SEOUDI_GRAPHQL = 'https://mcprod.seoudisupermarket.com/graphql'

export const seoudi: ShopDef = {
  id: 'seoudi',
  name: 'Seoudi',
  domain: 'seoudisupermarket.com',
  categories: ['grocery'],
  mode: 'direct',
  pricenaName: /seoudi/i,
  searchUrl: (q) => `${base}/search?q=${encodeURIComponent(q)}`,
  search: magentoSearch({ id: 'seoudi', name: 'Seoudi' }, { endpoint: SEOUDI_GRAPHQL, productBase: base }),
  datacenter: 'yes',
  note: 'Grocery chain with its own stock. Magento GraphQL; the storefront gates product pages behind a delivery area.',
}

export interface SeoudiProduct {
  name: string
  sku: string
  price: number | null
  stock: ListingStock
}

/** One GraphQL answer → one product, or null when the answer carries no item. */
export function parseSeoudiProduct(json: string): SeoudiProduct | null {
  const item = (JSON.parse(json) as any)?.data?.products?.items?.[0]
  if (!item) return null
  const value = Number(item?.price_range?.minimum_price?.final_price?.value)
  return {
    name: String(item.name ?? ''),
    sku: String(item.sku ?? ''),
    price: Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null,
    stock: item.stock_status === 'IN_STOCK' ? 'in_stock' : item.stock_status === 'OUT_OF_STOCK' ? 'out_of_stock' : null,
  }
}

/** One product's price and stock, by its url_key, from Seoudi's own API. */
export async function seoudiProductByUrlKey(urlKey: string, io: ShopIo): Promise<SeoudiProduct | null> {
  const query = `{products(filter:{url_key:{eq:"${urlKey.replace(/["\\]/g, '')}"}}){items{name sku stock_status price_range{minimum_price{final_price{value}}}}}}`
  const body = await io.fetchText(`${SEOUDI_GRAPHQL}?query=${encodeURIComponent(query)}`, 2)
  return parseSeoudiProduct(body)
}
