/**
 * One product, several shops, one number: what the difference costs.
 *
 * A ledger is evidence. It answers "where did this price come from and when was it
 * read", one row at a time, and it is the right shape for checking a number and the
 * wrong shape for shopping: 84 rows do not tell a person which television to buy.
 *
 * A comparison is the same evidence asked one question: for this exact product, which
 * shop is cheapest and what does the other one cost. Four rules decide what may enter:
 *
 * 1. Only rows whose price was confirmed on the product's own page. A row that only the
 *    shop's API answered is a real reading, but it is not the same evidence, and mixing
 *    the two makes a comparison that looks uniform and is not.
 * 2. Nothing that cannot be bought. A product the page says is sold out is not the
 *    cheapest place to buy it; sending someone to a shop for an item that is not there
 *    is worse than telling them the higher price.
 * 3. Nothing the outlier check rejected: another seller's asking price on a marketplace,
 *    a different pack size, a bundle with a gift.
 * 4. Two shops at least, and the same product exactly: same model code, same size. The
 *    Samsung 43U8000H and the 55U8000H are two televisions, not one product at two prices.
 *
 * Everything left out is left out with a reason and counted, so a comparison that is
 * missing a shop says why instead of looking complete.
 */
import { productIdentity, sameProduct, type Identity } from './identity.js'

export interface LedgerRow {
  product: string
  url: string
  shop: string
  price: number
  status: string
  /** Who sells it on that shop's page, when the page says. Null when the page did not say. */
  seller?: string | null
  /** Set when the shop could not be read at all, with the reason. Such a row is a blind spot, not coverage. */
  unreachable?: string | null
  stock?: string | null
  recordedAt?: string | null
  outlier?: { kind: string } | null
}

export interface Side {
  shop: string
  price: number
  url: string
  readAt: string | null
  /**
   * Who sells it there, when the shop hosts other sellers. A price from a marketplace
   * without this reads as the shop's own price, and the reader fills in the shop's name
   * himself and is wrong: the 12.6% "saving" on a Samsung 43 was HyperOne against a
   * seller called Super M, not against Noon.
   */
  seller: string | null
  /**
   * True when the number came from the shop's own product API rather than its rendered
   * page. It is still the shop's own price for that product and pack, so it compares; the
   * marker says how it was read, because an API and a page can disagree (HyperOne's did
   * on stock, and once on price).
   */
  fromApi: boolean
}

export interface Comparison {
  /** The product as the cheapest shop names it, which is the title a person reads. */
  product: string
  model: string | null
  size: string | null
  shopCount: number
  cheapest: Side
  priciest: Side
  /** What buying at the dearest shop costs over the cheapest, in the ledger's currency. */
  difference: number
  /** The same, as a percentage of the cheapest price. */
  differencePct: number
  /**
   * What the two numbers actually are. A marketplace seller's price against a shop's own
   * price is not a shop-against-shop comparison, and the two must never be printed as if
   * they were: only one of them is what a "cheapest shop" column claims.
   */
  kind: 'shop vs shop' | 'shop vs marketplace seller'
  /** Every shop's price for this product, cheapest first, each with its seller. */
  prices: { shop: string; price: number; seller: string | null; fromApi: boolean }[]
  /** The model codes the shops write for it, when they do not write the same one. */
  modelCodes: string[]
  /**
   * What has to be checked before this difference is quoted as a saving. Null when
   * nothing does. A note here is not a doubt about the prices, it is a doubt about
   * whether they are the same thing - the check that turns a number into advice.
   */
  note: string | null
}

export interface Excluded {
  reason: 'not verified' | 'not for sale' | 'outlier' | 'seller unknown' | 'only one shop'
  product: string
  shop: string
  price: number
  detail: string
}

/**
 * Shops that host other people's stock. Everywhere else the shop is the seller, so a
 * price on the page is the shop's own; here it is only the shop's own when the page says
 * the shop is the seller, and a marketplace seller's asking price is not the shop's price.
 */
const MARKETPLACE = new Set(['noon', 'amazon'])

/**
 * Is this seller the shop itself? "noon" sells on noon; "Super M" sells on noon.
 * Kept for readers of the ledger: the comparison does not hide a third-party row any
 * more, it names the seller beside the price.
 */
function sellerIsShop(seller: string, shop: string): boolean {
  const slug = (v: string) => v.toLowerCase().replace(/[^a-z]/g, '')
  const [a, b] = [slug(seller), slug(shop)]
  if (!a || !b) return false
  if (a === b || a.includes(b) || b.includes(a)) return true
  // The shop's trading name, where it differs from its id.
  const TRADING: Record<string, RegExp> = {
    amazon: /amazon/i,
    noon: /noon/i,
    btech: /b\.?tech/i,
    dream2000: /dream\s?2000/i,
    kimostore: /kimo/i,
  }
  return TRADING[shop]?.test(seller) ?? false
}

/** Tokens the model reader picks up that are a display or marketing spec, not a model. */
const FEATURE = /^(HDR10?|DOLBY|VISION|MINI|QLED|NEO|SMART|CRYSTAL|UHD|FHD|LED|LCD)$/i

const round2 = (n: number) => Math.round(n * 100) / 100

/** Do two model codes name the same core, with only a prefix or a suffix between them? */
function sharesCore(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()]
  if (x === y || x.includes(y) || y.includes(x)) return true
  let i = 0
  while (i < x.length && i < y.length && x[i] === y[i]) i++
  return i >= 6
}

/** Why this row cannot be compared with another shop's, or null when it can. */
function whyNot(row: LedgerRow): Excluded | null {
  const base = { product: row.product, shop: row.shop, price: row.price }
  // A price from the shop's own API is the shop's price for that product and pack, so it
  // is compared; it is carried with fromApi so the reader can see how it was read. Every
  // other status is still refused.
  if (row.status !== 'VERIFIED' && row.status !== 'API ONLY')
    return { ...base, reason: 'not verified', detail: row.status }
  if (row.stock === 'out_of_stock') return { ...base, reason: 'not for sale', detail: 'the page says sold out' }
  // A price on a marketplace page belongs to whoever sells it there. With the seller read
  // and carried beside the number it is an honest row; without it the row is the shop's
  // price only in the reader's head, and that is where the wrong comparison comes from.
  if (!row.seller && MARKETPLACE.has(row.shop)) {
    return { ...base, reason: 'seller unknown', detail: 'the shop hosts other sellers and this listing\'s seller was not read' }
  }
  if (row.outlier) return { ...base, reason: 'outlier', detail: row.outlier.kind }
  return null
}

/**
 * Every product more than one shop sells, cheapest first by saving. Rows that cannot be
 * compared are returned with their reason rather than dropped.
 */
export function buildComparisons(rows: LedgerRow[]): { comparisons: Comparison[]; excluded: Excluded[] } {
  const excluded: Excluded[] = []
  const usable: LedgerRow[] = []
  for (const row of rows) {
    const no = whyNot(row)
    if (no) excluded.push(no)
    else usable.push(row)
  }

  const groups: { ids: Identity[]; rows: LedgerRow[] }[] = []
  for (const row of usable) {
    const id = productIdentity(row.product)
    if (!id.confident) {
      excluded.push({ reason: 'not verified', product: row.product, shop: row.shop, price: row.price, detail: 'no product identity' })
      continue
    }
    const home = groups.find((g) => g.ids.some((other) => sameProduct(id, other)))
    if (home) {
      home.rows.push(row)
      home.ids.push(id)
    } else groups.push({ ids: [id], rows: [row] })
  }

  const comparisons: Comparison[] = []
  for (const g of groups) {
    const shops = new Map<string, LedgerRow>()
    for (const row of g.rows) {
      // One shop, one price: the cheapest of its rows for this product, so a shop that
      // lists the same item twice does not occupy two places.
      const held = shops.get(row.shop)
      if (!held || row.price < held.price) shops.set(row.shop, row)
    }
    const list = [...shops.values()].sort((a, b) => a.price - b.price)
    if (list.length < 2) {
      const only = list[0]
      excluded.push({
        reason: 'only one shop',
        product: only.product,
        shop: only.shop,
        price: only.price,
        detail: 'no other shop sells this product',
      })
      continue
    }
    const cheapest = list[0]
    const priciest = list[list.length - 1]
    const id = productIdentity(cheapest.product)
    const difference = round2(priciest.price - cheapest.price)
    const differencePct = cheapest.price > 0 ? Math.round((difference / cheapest.price) * 1000) / 10 : 0
    // The shops' own model codes, so a regional suffix difference is visible instead of
    // being smoothed away by the fuzzy model match that put them in one group.
    const modelCodes = [...new Set(list.flatMap((r) => productIdentity(r.product).models))]
      .filter((m) => m.length >= 4 && !FEATURE.test(m))
      .sort()
    // "43U8000H" and "U8000H" are the same code with the size in front of it, which the
    // sizes already carry; only a difference beyond that is worth a reader's attention.
    const bare = (m: string) => m.replace(/^\d+/, '')
    const sameBare = new Set(modelCodes.map(bare)).size <= 1
    const notes: string[] = []
    if (modelCodes.length > 1 && !sameBare) {
      // "UA43F6000F" and "UA43F6000FUXEG" are one model with a regional suffix, and
      // "UA55U8000HGXXP" and "UA55U8000HUXEG" differ only after the same ten characters.
      // Two codes that share no such core are two codes, and the group rests on a fuzzy match.
      const suffixOnly = modelCodes.every((a) => modelCodes.every((b) => sharesCore(a, b)))
      notes.push(
        suffixOnly
          ? `the model codes differ only in their suffix (${modelCodes.join(' / ')})`
          : `the shops' model codes do not match (${modelCodes.join(' / ')})`,
      )
    }
    // A dearer price more than double the cheapest is either a real spread or two
    // different things; either way it is not quoted as a saving until someone looks.
    if (differencePct >= 100) notes.push('the dearer price is more than double the cheapest')
    comparisons.push({
      product: cheapest.product,
      model: id.models.join(' ') || null,
      size: id.sizes.join(' ') || null,
      shopCount: list.length,
      cheapest: {
        shop: cheapest.shop,
        price: cheapest.price,
        url: cheapest.url,
        readAt: cheapest.recordedAt ?? null,
        seller: cheapest.seller ?? null,
        fromApi: cheapest.status === 'API ONLY',
      },
      priciest: {
        shop: priciest.shop,
        price: priciest.price,
        url: priciest.url,
        readAt: priciest.recordedAt ?? null,
        seller: priciest.seller ?? null,
        fromApi: priciest.status === 'API ONLY',
      },
      difference,
      differencePct,
      // "noon Grocery" sells on noon and is noon; "Super M" sells on noon and is not.
      // A seller's name on the row is not by itself a third party.
      kind: [cheapest, priciest].some((r) => r.seller != null && !sellerIsShop(r.seller, r.shop))
        ? 'shop vs marketplace seller'
        : 'shop vs shop',
      prices: list.map((r) => ({ shop: r.shop, price: r.price, seller: r.seller ?? null, fromApi: r.status === 'API ONLY' })),
      modelCodes,
      note: notes.length ? notes.join('; ') : null,
    })
  }

  comparisons.sort((a, b) => b.difference - a.difference)
  return { comparisons, excluded }
}
