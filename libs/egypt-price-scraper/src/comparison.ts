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
   * Who sells it: the shop, a seller on the shop's site, or nobody read it. The seller string
   * alone cannot say, because a null is both "no seller named" and "nobody looked".
   */
  sellerOwner: SellerOwnership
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
  /** Every shop's price for this product, cheapest first, each with its seller and its owner. */
  prices: { shop: string; price: number; seller: string | null; sellerOwner: SellerOwnership; fromApi: boolean }[]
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
 * What a shop's own product pages do about the seller, one entry per shop there is evidence for
 * and nothing else.
 *
 * This answers the question a null seller string cannot: on a shop whose pages publish a seller
 * line, a row with no seller string is a seller nobody read; on a shop whose pages carry no seller
 * line at all, the same null is the shop selling its own stock. Both are honest and they print
 * differently. A shop with no entry here is unread: nothing is known about its pages, and an
 * unknown shop's silence is not evidence that it sells its own stock.
 *
 * Every entry says where that was read and when. The guard in test/seller-allowlist.test.ts fails
 * an entry without evidence, so this record cannot grow by guesswork.
 */
export interface SellerLineRecord {
  /** present: the page names a seller. none: the page carries no seller line, so the shop is the seller. */
  sellerLine: 'present' | 'none'
  /** Where and when that was read, with the page's own words where it has any. */
  evidence: string
}

export const SELLER_LINE_BY_SHOP: Record<string, SellerLineRecord> = {
  // "Sold by" in the buy box beside the price. The first "Sold by" on some pages belongs to a
  // "prices from other sellers" widget, so the reader takes the one next to the price.
  btech: {
    sellerLine: 'present',
    evidence: 'buy box carries "Sold by" (read 07/12 06:04, again 20:48 on /en/p/27e816f5-3f74-4b9e-8b45-4ec64ece91ea)',
  },
  // "Sold By" plus a link to /en/seller/…; its own stock trades as "Raya Shop".
  raya: {
    sellerLine: 'present',
    evidence: 'product page carries "Sold By" and a seller link (read 07/12 06:05, again 20:48 on the Anker A110E)',
  },
  // "Sold & Delivered by : Radio Talaat" on the A56 at 28,139.
  carrefour: {
    sellerLine: 'present',
    evidence: 'A56 page says "Sold & Delivered by : Radio Talaat" (read 07/12 06:02)',
  },
  noon: { sellerLine: 'present', evidence: 'product page names the seller, e.g. "Super M" (read 07/12 04:50–05:10)' },
  amazon: {
    sellerLine: 'present',
    evidence: 'buy box names the seller; not re-read 07/12 20:48 (503 from this IP), its 16 rows are blind spots',
  },
  homzmart: { sellerLine: 'present', evidence: 'page data carries seller_id and seller_name (read 07/12 20:48)' },
  // The shop's own structured data names its seller as "البدر جروب - ELBADR GROUP STORES", which is
  // the shop itself, so a row that reads that string is the shop's own stock.
  elbadr: {
    sellerLine: 'present',
    evidence: 'JSON-LD seller = "البدر جروب - ELBADR GROUP STORES" (read 07/12 20:49 on /logitech-g102-lightsync-rgb-6-button-gaming-mouse-1)',
  },
  dream2000: { sellerLine: 'none', evidence: 'product page, 1.06 MB read 07/12 20:48: no seller line and no seller field' },
  kimostore: { sellerLine: 'none', evidence: 'product page, 732 KB read 07/12 20:48: no seller line' },
  metro: { sellerLine: 'none', evidence: 'product page, 67 KB read 07/12 20:48: no seller line' },
  spinneys: { sellerLine: 'none', evidence: 'product page, 238 KB read 07/12 20:48: no seller line' },
  hyperone: { sellerLine: 'none', evidence: 'electronics product page, 210 KB read 07/12 20:48: no seller line' },
  seoudi: { sellerLine: 'none', evidence: 'product page, 978 KB read 07/12 20:48: no seller line' },
  // A supermarket with no third party on its pages, read in the browser because the site is a
  // React app that renders its product page client-side: 155.75 EGP, add to cart, related
  // products, and no seller line in the page text.
  kheirzaman: {
    sellerLine: 'none',
    evidence: 'product page rendered in a browser, read 07/12 20:51 (1,421 chars): price and add to cart, no seller line',
  },
}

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
  // The store's own structured data names it in Arabic and in Latin; both are the shop.
  elbadr: ['elbadr', 'el badr', 'el badr group', 'البدر جروب - elbadr group stores', 'elbadr group stores'],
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

/**
 * A seller name reduced to its letters and digits, for an exact comparison of two names.
 * Letters, not just a-z: a name written in Arabic keeps its letters. Stripping them used to
 * reduce every Arabic seller name to the empty string, and two different shops' names would
 * then match each other.
 */
export const sellerNameKey = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/**
 * Who is selling this price. Three answers because there are three facts: the shop itself,
 * somebody selling on the shop's site, and nobody read it. The third is not a smaller version
 * of the first, and the whole point of the null rule is that it cannot be printed as one.
 */
export type SellerOwnership = 'shop' | 'marketplace' | 'unread'

export function sellerOwnership(row: {
  shop: string
  seller?: string | null
  sellerRead?: boolean
}): SellerOwnership {
  if (row.seller != null && row.seller !== '')
    return sellerIsShop(row.seller, row.shop) ? 'shop' : 'marketplace'
  // No seller string on the row. Whether that is the shop depends on what this shop's pages do,
  // not on whether the row happens to carry a flag: a shop whose pages carry no seller line has
  // no other seller to name, so its silence is the shop. A shop we have never read is unread.
  const shape = SELLER_LINE_BY_SHOP[row.shop]
  if (!shape) return 'unread'
  return shape.sellerLine === 'none' ? 'shop' : 'unread'
}

/**
 * Is this price the shop's own stock? Only when the seller is the shop, or the shop's pages carry
 * no seller line at all. A price whose seller nobody read is not the shop's own: it is unknown.
 */
export function isOwnStock(shop: string, seller: string | null | undefined): boolean {
  return sellerOwnership({ shop, seller }) === 'shop'
}

/**
 * The seller field's own state, from the same source the owner comes from: one rule, two views.
 * 'silent' here means the page carries no seller line, which is a fact about the shop's pages and
 * not a hole in the read.
 */
export function sellerFieldState(row: { shop: string; seller?: string | null; sellerRead?: boolean }): FieldState {
  if (sellerOwnership(row) === 'unread') return 'unread'
  return row.seller == null || row.seller === '' ? 'silent' : 'read'
}

/**
 * Is this seller the shop itself? Only an exact match against a name on the shop's own list.
 * Kept for readers of the ledger: the comparison does not hide a third-party row any more, it
 * names the seller beside the price.
 */
function sellerIsShop(seller: string, shop: string): boolean {
  const names = SHOP_TRADING_NAMES[shop]
  if (!names) return false
  return names.some((n) => sellerNameKey(n) === sellerNameKey(seller))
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
  // Who sells it, read from the row's own seller and the shop's page shape rather than from a
  // guess. A shop whose pages name a seller, with no seller on the row, is a GAP; so is a shop
  // nobody has read at all. "No seller string" and "I did not look" used to be the same null and
  // the code picked the reading that let the row through. They are two reasons now.
  const owner = sellerOwnership(row)
  if (owner === 'unread') {
    const shape = SELLER_LINE_BY_SHOP[row.shop]
    return shape
      ? { ...base, reason: 'seller unread', detail: 'this shop\'s pages name a seller and this listing\'s seller was not read' }
      : {
          ...base,
          reason: 'seller unknown',
          detail: 'nothing is known about this shop\'s pages for a seller line, so the owner of this price is unknown',
        }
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
  if (owner === 'marketplace' && !options.includeMarketplaceSellers)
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
          seller: sellerFieldState(cheapest),
          struckPrice: fieldState(cheapest.struckPrice, cheapest.struckPriceRead),
          delivery: fieldState(cheapest.delivery, cheapest.deliveryRead),
        },
        sellerOwner: sellerOwnership(cheapest),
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
          seller: sellerFieldState(priciest),
          struckPrice: fieldState(priciest.struckPrice, priciest.struckPriceRead),
          delivery: fieldState(priciest.delivery, priciest.deliveryRead),
        },
        sellerOwner: sellerOwnership(priciest),
        fromApi: priciest.status === 'API ONLY',
      },
      difference,
      differencePct,
      // "noon Grocery" sells on noon and is noon; "Super M" sells on noon and is not.
      // A seller's name on the row is not by itself a third party, and an unread seller is
      // neither: it is a row that cannot say who is selling, which is why it is not here.
      kind: [cheapest, priciest].some((r) => sellerOwnership(r) === 'marketplace')
        ? 'shop vs marketplace seller'
        : 'shop vs shop',
      prices: list.map((r) => ({
        shop: r.shop,
        price: r.price,
        seller: r.seller ?? null,
        sellerOwner: sellerOwnership(r),
        fromApi: r.status === 'API ONLY',
      })),
      modelCodes,
      note: notes.length ? notes.join('; ') : null,
    })
  }

  comparisons.sort((a, b) => b.difference - a.difference)
  return { comparisons, excluded }
}
