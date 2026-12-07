import type { Listing, ShopDef } from '../types.js'
import { blockAware } from '../net.js'
import { productFromHtml } from '../confirm.js'

const base = 'https://www.carrefouregypt.com/mafegy/en'

/** Product pages read per search: enough to hold the matching pack sizes, few enough to stay quick. */
const MAX_PRODUCT_PAGES = 6

/**
 * Carrefour's search page is a client-rendered app: the results themselves are not in
 * the HTML, so a search page carries no prices at all. The product links are in it
 * though - `/<slug>/p/<sku>` - and each of those pages states its own price in its
 * schema.org Product offer. So the search is read as an index, and every price comes
 * off a product page.
 */
export function parseCarrefourSearch(html: string): { url: string; slug: string }[] {
  const out: { url: string; slug: string }[] = []
  const seen = new Set<string>()
  for (const m of html.matchAll(/([a-z0-9][a-z0-9-]{6,})\/p\/(\d{4,})/g)) {
    const slug = m[1]
    const sku = m[2]
    if (seen.has(sku)) continue
    seen.add(sku)
    out.push({ url: `${base}/${slug}/p/${sku}`, slug })
  }
  return out
}

/**
 * The links worth opening first: the ones whose slug carries the query's own words.
 * Carrefour's search returns every size of a product, and the first six links for
 * "fairy 2l" are the 420 ml and 620 ml bottles. Reading the six best-matching slugs
 * instead of the first six is the difference between finding the product and reporting
 * that the shop does not sell it.
 */
export function rankByQuery(
  links: { url: string; slug: string }[],
  query: string,
): { url: string; slug: string }[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
  const score = (slug: string) => words.filter((w) => slug.includes(w)).length
  return [...links].sort((a, b) => score(b.slug) - score(a.slug))
}

/**
 * Carrefour Egypt.
 *
 * Read directly: the site answers a plain HTTP client when the request carries a full
 * desktop-Chrome header set, and a thin one gets a 53-byte page with no text (the
 * blocked case, refused as a block rather than read as an empty result). The browser
 * service stays as the fallback for a real WAF block.
 */
export const carrefour: ShopDef = {
  id: 'carrefour',
  name: 'Carrefour',
  domain: 'carrefouregypt.com',
  categories: ['grocery', 'phones', 'appliances', 'electronics', 'furniture', 'laptops'],
  mode: 'direct',
  needsBrowser: true,
  searchUrl: (q) => `${base}/search?keyword=${encodeURIComponent(q)}`,
  search: async (q, io) => {
    const html = await blockAware(
      'Carrefour',
      io.fetchText(`${base}/search?keyword=${encodeURIComponent(q)}`, 1),
    )
    const links = rankByQuery(parseCarrefourSearch(html), q).slice(0, MAX_PRODUCT_PAGES)
    const pages = await Promise.all(
      links.map(async (l) => {
        try {
          const page = productFromHtml(await io.fetchText(l.url, 1))
          const listing: Listing = {
            source: 'carrefour',
            store: 'Carrefour',
            // The slug names the product and the page names it properly; the page wins.
            title: page.name ?? l.slug.replace(/-/g, ' '),
            url: l.url,
            storeSearchUrl: null,
            price: page.price,
            rating: null,
            ratingCount: null,
            sold: null,
            stock: page.stock,
            image: null,
          }
          return listing
        } catch {
          // One product page that will not load is one product missing, not a failed shop.
          return null
        }
      }),
    )
    return pages.filter((l): l is Listing => l != null)
  },
  datacenter: 'yes',
  note: 'Search page indexes product links; each price is read off the product page schema.org offer. Full Chrome headers required (a thin client gets a 53-byte empty page).',
}
