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
 * 3. Nothing rejected on provenance: another seller's asking price on a marketplace, whatever
 *    its size; a different pack; a bundle with a gift. The reason is recorded with the row, and a
 *    price the shop itself asks is never rejected for being high - it compares, with a note.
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
  /** True when the seller string was actually read from this listing's page. False or absent means nobody looked. */
  sellerRead?: boolean
  /** The shop's own before-discount price, when the page shows one. */
  struckPrice?: number | null
  /** True when the page was actually read for a struck price. False or absent means nobody looked. */
  struckPriceRead?: boolean
  /** The delivery window the page promised, in its own words. */
  delivery?: string | null
  /** True when the page was actually read for a delivery window. False or absent means nobody looked. */
  deliveryRead?: boolean
  /** Set when the shop could not be read at all, with the reason. Such a row is a blind spot, not coverage. */
  unreachable?: string | null
  stock?: string | null
  recordedAt?: string | null
  outlier?: { kind: string; why?: string; shopper?: string } | null
  /**
   * The shop's own price, far above the other offers for the same product. Real money and a
   * real row: it is compared, and the note says it is extraordinary so nobody reads it as the rate.
   */
  extraordinary?: string | null
  /**
   * A fact the row must carry wherever it is quoted: a struck-through list price, a seller
   * that is not the shop, a bundle. The caveat belongs on the row's own line, not in a
   * footnote under the table, because a footnote is what a reader skips.
   */
  caveat?: string | null
}

export interface Side {
  shop: string
  price: number
  url: string
  readAt: string | null
  /**
   * Whether it can actually be bought, as the page said it. Null means nobody read the stock
   * state, which is not the same as "in stock": a price you cannot buy is half an answer.
   */
  stock: string | null
  /** Three-state view of each optional field, so a consumer cannot read "unread" as "silent". */
  fields: { stock: FieldState; seller: FieldState; struckPrice: FieldState; delivery: FieldState }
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
  /**
   * Why the row is not in a comparison. The provenance kinds name the reason that actually
   * decided it: who is selling, or what is in the pack. "outlier" alone would say the number
   * was surprising, which is not a reason.
   */
  reason:
    | 'not verified'
    | 'not for sale'
    | 'third-party-seller'
    | 'different pack'
    | 'bundle with a gift'
    | 'seller unknown'
    // A gap we are closing: the page carries a seller line and this listing's seller was not read.
    // Kept apart from 'third-party-seller', which is a fact about who is selling.
    | 'seller unread'
    | 'only one shop'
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
/**
 * Shops whose product pages publish a seller line. On these, a row with no seller string is not
 * "the shop's own stock": it is a seller we did not read. The distinction is the whole point, so
 * the two states get two different reasons in the output.
 */
export const SELLER_LINE_SHOPS = new Set(['noon', 'amazon', 'raya', 'carrefour', 'btech', 'homzmart'])

const MARKETPLACE = new Set([
  'noon',
  'amazon',
  // Raya hosts other sellers on its own pages: every product page carries a "Sold By" line, the
  // same model carries several offers, and a Philips iron there was Jumpo Electronics, not Raya.
  // Its own stock trades as "Raya Shop" and "Raya Distribution".
  'raya',
])

/**
 * A shop's own trading names, one entry per name there is evidence for, and nothing else.
 *
 * An offer is the shop's own stock only when its seller string equals one of these exactly. A name
 * that merely contains the shop's name is a different business: "Rayashop Mobile" on Raya is a
 * seller account, not Raya Shop. Trimming a name until it matches ("Rayashop" minus "Mobile") is
 * not proof of ownership either; it only removes the word that made the doubt visible.
 *
 * Everything not on this list is a marketplace seller until someone adds it here, with evidence,
 * and the guard in test/seller-allowlist.test.ts fails on any seller string that has not been
 * looked at. By 7 Dec 2026 that had happened five times in one night (Super M on noon, Raya's
 * marketplace, Jumpo Electronics, Raya Distribution, Rayashop Mobile): a seller is a stranger
 * until a list says otherwise, because that is the normal structure of Egyptian electronics retail.
 */
export const SHOP_TRADING_NAMES: Record<string, string[]> = {
  // noon's grocery arm trades as "noon Grocery" and is noon; its marketplace sellers are everyone else.
  noon: ['noon', 'noon grocery'],
  amazon: ['amazon.eg', 'amazon', 'souq.com'],
  // Raya's own stock trades as "Raya Shop". "Rayashop Mobile" is not on this list on purpose.
  raya: ['raya shop', 'raya'],
  btech: ['b.tech', 'btech'],
  dream2000: ['dream 2000', 'dream2000'],
  kimostore: ['kimo store', 'kimostore'],
  elbadr: ['elbadr', 'el badr', 'el badr group'],
  carrefour: ['carrefour'],
}

/** Seller strings already read and found to belong to someone other than the shop. */
export const REVIEWED_MARKETPLACE_SELLERS = new Set([
  'super m',
  'jumpo electronics',
  'raya distribution',
  'rayashop mobile',
  'yahoo for all products',
  'techmart marketplace',
  'smart home',
  'miracle trading',
  'hardware market',
  'gearhub',
  'evolution e-commerce',
  'dataflow creative',
  // Carrefour's electronics listings are sold by third parties too; this one was read on its page.
  'radio talaat',
  // B.TECH's own pages name these as the seller of the listing, read 7 Dec 2026 06:04.
  'upgrade',
  'more shopping',
  'k&m the future makers',
  'wow-tech-for-electronic-trading',
  'nile_store',
  'delta sons',
  'eldebise store',
  'yalla-tager',
  'go shop',
])

/**
 * The three states any optional field can be in. A null used to mean both "the page said nothing"
 * and "nobody looked", and a rule that consumes it resolves to whichever reading lets the row pass.
 * So every optional field says which it is, and only 'silent' may be treated as a pass.
 *
 *   read   — the page was read and carried a value
 *   silent — the page was read and carried nothing
 *   unread — nobody looked
 */
export type FieldState = 'read' | 'silent' | 'unread'

export function fieldState(value: unknown, wasRead: boolean | undefined): FieldState {
  if (wasRead !== true) return 'unread'
  return value == null ? 'silent' : 'read'
}

const sellerKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Is this price the shop's own stock? A seller string on the shop's allowlist is the shop; a page
 * that publishes no seller line at all is a single-seller shop and the price is its own; anything
 * else is somebody selling on the shop's site.
 */
export function isOwnStock(shop: string, seller: string | null | undefined): boolean {
  if (seller) return sellerIsShop(seller, shop)
  return !SELLER_LINE_SHOPS.has(shop)
}

/**
 * Is this seller the shop itself? Only an exact match against a name on the shop's own list.
 * Kept for readers of the ledger: the comparison does not hide a third-party row any more, it
 * names the seller beside the price.
 */
function sellerIsShop(seller: string, shop: string): boolean {
  const names = SHOP_TRADING_NAMES[shop]
  if (!names) return false
  return names.some((n) => sellerKey(n) === sellerKey(seller))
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
export interface CompareOptions {
  /** Keep a marketplace seller's offer, with the seller named, instead of excluding it. */
  includeMarketplaceSellers?: boolean
}

function whyNot(row: LedgerRow, options: CompareOptions = {}): Excluded | null {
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
  // A shop whose pages publish a seller line, with no seller on the row, is a GAP, not a pass:
  // "no seller string" and "I did not look" used to be the same null, and the code picked the
  // reading that let the row through. They print differently now.
  if (!row.seller && SELLER_LINE_SHOPS.has(row.shop)) {
    return { ...base, reason: 'seller unread', detail: 'the page carries a seller line and this listing\'s seller was not read' }
  }
  if (!row.seller && MARKETPLACE.has(row.shop)) {
    return { ...base, reason: 'seller unknown', detail: 'the shop hosts other sellers and this listing\'s seller was not read' }
  }
  // A marketplace seller's asking price is not the shop's price, whatever its size: a 5x listing
  // and a 1.1x listing are the same fact about who is selling, and the shopper would be buying
  // from a stranger. The seller is named in the reason so the record says who it was.
  // Not limited to the shops already known to host sellers: on 7 Dec 2026 Carrefour's own
  // product page said "Sold & Delivered by : Radio Talaat", so the test has to be the seller
  // string against the shop's list, wherever the string turns up.
  // A marketplace seller's offer is kept when the caller asks for offers rather than shop prices
  // (the electronics half does): the seller is named on the row, so the reader knows what they
  // are buying and from whom. The grocery table still asks for the shop's own prices only.
  if (row.seller && !sellerIsShop(row.seller, row.shop) && !options.includeMarketplaceSellers)
    return { ...base, reason: 'third-party-seller', detail: `sold by ${row.seller}, not by the shop` }
  // The other kinds make the PRODUCT a different thing: a different pack, a bundle with a gift,
  // something nobody can buy. Each keeps its own name in the record.
  const kind = row.outlier?.kind
  if (kind === 'third-party-seller' && !options.includeMarketplaceSellers)
    return { ...base, reason: 'third-party-seller', detail: row.outlier?.why ?? 'a marketplace seller, not the shop' }
  if (kind === 'different-pack') return { ...base, reason: 'different pack', detail: row.outlier?.why ?? kind }
  if (kind === 'bundle-with-gift') return { ...base, reason: 'bundle with a gift', detail: row.outlier?.why ?? kind }
  if (kind && !(kind === 'third-party-seller' && options.includeMarketplaceSellers))
    return { ...base, reason: 'not for sale', detail: row.outlier?.why ?? kind }
  return null
}

/**
 * Every product more than one shop sells, cheapest first by saving. Rows that cannot be
 * compared are returned with their reason rather than dropped.
 */
export function buildComparisons(rows: LedgerRow[], options: CompareOptions = {}): { comparisons: Comparison[]; excluded: Excluded[] } {
  const excluded: Excluded[] = []
  const usable: LedgerRow[] = []
  for (const row of rows) {
    const no = whyNot(row, options)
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
    // A price the shop itself is asking, far above the others, is real and stays; the note is
    // what stops it being read as the going rate.
    for (const r of [cheapest, priciest]) {
      if (r.extraordinary) notes.push(`${r.shop}: ${r.extraordinary}`)
      if (r.caveat) notes.push(`${r.shop}: ${r.caveat}`)
    }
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
        stock: cheapest.stock ?? null,
        fields: {
          stock: fieldState(cheapest.stock, cheapest.stock != null ? true : (cheapest as { stockRead?: boolean }).stockRead),
          seller: fieldState(cheapest.seller, cheapest.sellerRead ?? (cheapest.seller != null ? true : undefined)),
          struckPrice: fieldState(cheapest.struckPrice, cheapest.struckPriceRead),
          delivery: fieldState(cheapest.delivery, cheapest.deliveryRead),
        },
        fromApi: cheapest.status === 'API ONLY',
      },
      priciest: {
        shop: priciest.shop,
        price: priciest.price,
        url: priciest.url,
        readAt: priciest.recordedAt ?? null,
        seller: priciest.seller ?? null,
        stock: priciest.stock ?? null,
        fields: {
          stock: fieldState(priciest.stock, priciest.stock != null ? true : (priciest as { stockRead?: boolean }).stockRead),
          seller: fieldState(priciest.seller, priciest.sellerRead ?? (priciest.seller != null ? true : undefined)),
          struckPrice: fieldState(priciest.struckPrice, priciest.struckPriceRead),
          delivery: fieldState(priciest.delivery, priciest.deliveryRead),
        },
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
