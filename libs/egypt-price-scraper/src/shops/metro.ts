import type { Listing } from '../types.js'
import type { ShopDef } from '../types.js'

const base = 'https://www.metro-markets.com'
const ent = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

/**
 * Metro Markets' search page (Laravel; the query parameter is `key`). Each
 * product card: a /product/<slug>/<id> link, an <h5> title, a price in
 * `<p class="after">`, and an add-to-cart form when the branch sells it.
 */
export function parseMetroSearch(html: string): Listing[] {
  const out: Listing[] = []
  const seen = new Set<string>()
  for (const card of html.split('class="product-card card"').slice(1)) {
    const href = card.match(/href="(https?:\/\/[^"]*\/product\/[^"]+|\/product\/[^"]+)"/)?.[1]
    const title = card.match(/<h5>\s*([^<]{2,200}?)\s*<\/h5>/)?.[1]
    if (!href || !title || title === 'Brand') continue
    const url = href.startsWith('http') ? href : `${base}${href}`
    if (seen.has(url)) continue
    seen.add(url)
    const price = Number((card.match(/class="after">\s*([\d.,]+)\s*(?:LE|EGP)/)?.[1] ?? '').replace(/,/g, ''))
    out.push({
      source: 'metro', store: 'Metro Markets', title: ent(title).trim(), url, storeSearchUrl: null,
      price: price > 0 ? price : null,
      rating: null, ratingCount: null,
      // The card only carries an add-to-cart form while the branch sells the item.
      sold: /add-product-form/.test(card) ? 'in stock' : 'out of stock',
      image: card.match(/data-src="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&') ?? null,
    })
    if (out.length >= 30) break
  }
  return out
}

export const metro: ShopDef = {
  id: 'metro', name: 'Metro Markets', domain: 'metro-markets.com',
  categories: ['grocery', 'appliances', 'electronics'], mode: 'direct',
  searchUrl: q => `${base}/search?key=${encodeURIComponent(q)}`,
  search: async (q, io) => {
    const html = await io.fetchText(`${base}/search?key=${encodeURIComponent(q)}`, 2)
    if (!/product-card/.test(html)) throw new Error('Metro showed no search page (blocked?)')
    return parseMetroSearch(html)
  },
  datacenter: 'yes',
  note: 'Hypermarket chain. Server-rendered search page; the query parameter is `key`, not `q`.',
}
