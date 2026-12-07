import { magentoSearch } from './magento.js'
import type { ShopDef } from '../types.js'

const base = 'https://www.rayashop.com/en'
export const raya: ShopDef = {
  id: 'raya', name: 'Raya Shop', domain: 'rayashop.com',
  categories: ['phones', 'laptops', 'appliances', 'electronics'], mode: 'direct', pricenaName: /raya/i,
  searchUrl: q => `${base}/catalogsearch/result?q=${encodeURIComponent(q)}`,
  // The site is a Nuxt app over Magento; its GraphQL answers plain GETs.
  search: magentoSearch({ id: 'raya', name: 'Raya Shop' }, { endpoint: 'https://api-rayashop.global.ssl.fastly.net/graphql', productBase: base }),
  datacenter: 'yes',
  note: 'Phones, laptops, appliances. Magento GraphQL (GET).',
}

/**
 * Raya is a marketplace, and its GraphQL says so in the SKU.
 *
 * One model comes back as several items, one per seller: UA43U8000H (Raya Shop's own stock),
 * UA43U8000H-super-m (a marketplace seller), UA43U8000H-Raya Distribution (Raya's distribution
 * arm, a different offer at a different price). Taking the first item, or the one whose name
 * matches, picks a price without knowing whose it is.
 *
 * So the price and the seller are read from the same item, never from the page around it: the
 * suffix after the base SKU is the seller, and a bare SKU is Raya's own stock.
 */
export interface RayaOffer {
  /** The item's own SKU, which is what ties this price to this seller. */
  sku: string
  /** Who is selling at this price: "Raya Shop" for the shop's own stock. */
  seller: string
  price: number
  /** True when the shop itself is the seller, which is the only kind that is a shop price. */
  own: boolean
}

const RAYA_OWN = 'Raya Shop'

type GqlItem = {
  sku?: string | null
  price_range?: { minimum_price?: { final_price?: { value?: number | null } | null } | null } | null
}

export function rayaOffers(items: GqlItem[], baseSku: string): RayaOffer[] {
  const out: RayaOffer[] = []
  const base = baseSku.toUpperCase()
  for (const item of items) {
    const sku = (item.sku ?? '').trim()
    const price = item.price_range?.minimum_price?.final_price?.value
    if (!sku || typeof price !== 'number') continue
    // Only this model's items, and only as a seller suffix: "UA43U8000H-super-m" is this model
    // sold by super m, while "UA43U8000HX" is a different model whose code happens to start the
    // same way. A search for one code returns accessories and other sizes too.
    const rest = sku.slice(base.length)
    if (sku.slice(0, base.length).toUpperCase() !== base) continue
    if (rest !== '' && !rest.startsWith('-')) continue
    const suffix = rest.replace(/^-/, '').trim()
    out.push({
      sku,
      seller: suffix ? suffix.replace(/-/g, ' ') : RAYA_OWN,
      price,
      own: suffix === '',
    })
  }
  return out
}

/** The shop's own offer, or null when Raya itself does not list this model. */
export const rayaOwnOffer = (offers: RayaOffer[]): RayaOffer | null => offers.find((o) => o.own) ?? null
