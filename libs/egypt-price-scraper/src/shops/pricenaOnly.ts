// Shops that can't be read over plain HTTP: only Pricena's copy of their offers.
import type { ShopDef } from '../types.js'

const enc = encodeURIComponent

// Its product search API answers 403 and the site loads a Turnstile challenge.
export const sigma: ShopDef = {
  id: 'sigma',
  name: 'Sigma Computer',
  domain: 'sigma-computer.com',
  categories: ['laptops', 'electronics'],
  mode: 'pricena',
  pricenaName: /sigma/i,
  searchUrl: (q) => `https://www.sigma-computer.com/en/search?q=${enc(q)}`,
  note: 'Search API is behind Cloudflare Turnstile; Pricena only.',
}

// A Vercel bot checkpoint (429) answers plain HTTP clients; only a real browser gets the site.
export const dubaiphone: ShopDef = {
  id: 'dubaiphone',
  name: 'Dubai Phone',
  domain: 'dubaiphone.net',
  categories: ['phones', 'laptops', 'electronics'],
  mode: 'pricena',
  pricenaName: /dubai\s*phone/i,
  searchUrl: (q) => `https://www.dubaiphone.net/en/category/all?search=${enc(q)}`,
  note: 'Needs a headless browser (Vercel checkpoint); Pricena only.',
}
