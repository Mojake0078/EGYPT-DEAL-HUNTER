import type { Listing, ListingStock, ShopDef } from '../types.js'
import { blockAware } from '../net.js'

const base = 'https://spinneys-egypt.com'
const ent = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

/**
 * Spinneys Egypt's search page (Nuxt, server-rendered). Each product card:
 * an /en/product/<slug> link, `<p class="product-name">` title, and the price as
 * `<bdi dir="ltr">274.95</bdi> EGP`. The card's stepper button is the add control;
 * a card that cannot be bought carries a disabled or "notify" control instead.
 */
export function parseSpinneysSearch(html: string): Listing[] {
  const out: Listing[] = []
  const seen = new Set<string>()
  for (const card of html.split('<article class="ProductCard').slice(1)) {
    const href = card.match(/href="(\/en\/product\/[^"]+)"/)?.[1]
    const title = card.match(/class="product-name[^"]*">\s*([^<]{2,200}?)\s*</)?.[1]
    if (!href || !title) continue
    const url = `${base}${href}`
    if (seen.has(url)) continue
    seen.add(url)
    const price = Number((card.match(/<bdi dir="ltr">\s*([\d.,]+)\s*<\/bdi>\s*EGP/)?.[1] ?? '').replace(/,/g, ''))
    // The stepper is the add control; "notify" or a disabled control means it cannot be bought.
    const stock: ListingStock = /disabled|Notify me|out of stock/i.test(card)
      ? 'out_of_stock'
      : /CardStepper|Add to cart|add-to-cart/i.test(card)
        ? 'in_stock'
        : null
    out.push({
      source: 'spinneys', store: 'Spinneys', title: ent(title).trim(), url, storeSearchUrl: null,
      price: price > 0 ? price : null,
      rating: null, ratingCount: null,
      sold: stock === 'out_of_stock' ? 'Out of stock' : null,
      stock,
      image: card.match(/<img src="(https:\/\/[^"]+)"/)?.[1]?.replace(/&amp;/g, '&') ?? null,
    })
    if (out.length >= 40) break
  }
  return out
}

export const spinneys: ShopDef = {
  id: 'spinneys', name: 'Spinneys', domain: 'spinneys-egypt.com',
  categories: ['grocery'], mode: 'direct',
  searchUrl: q => `${base}/en/search?q=${encodeURIComponent(q)}`,
  search: async (q, io) =>
    parseSpinneysSearch(await blockAware('Spinneys', io.fetchText(`${base}/en/search?q=${encodeURIComponent(q)}`, 1))),
  datacenter: 'yes',
  note: 'Spinneys Egypt grocery (Nuxt, server-rendered product cards). The query parameter is `q` on /en/search.',
}
