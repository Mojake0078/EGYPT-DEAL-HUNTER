/**
 * The offer a page is showing, and whether this read is the same offer as last time.
 *
 * A price on its own cannot say it is old. An offer can: a page that said "20% OFF,
 * ends in 2 days" and four minutes later says "24% OFF, ends in 5 days" is not a page
 * with a new price - it is a page from three days ago, served from a cache. That is
 * the one signal a stale read leaves behind, and it costs nothing to keep.
 *
 * Coverage is not complete, so it is measured and printed rather than assumed:
 * Carrefour publishes a percentage and an end date as text, Noon and Elbadr publish
 * an end date in their schema.org offer, and Metro publishes neither. Where the offer
 * says nothing, the fallback is age: a read older than STALE_AFTER_HOURS is not a
 * current price either.
 */

/** What the page says about the offer around the price. Every field may be absent. */
export interface Offer {
  price: number | null
  /** The struck-through price the page shows beside the price, when it shows one. */
  listPrice: number | null
  /** "24% OFF" as a number: 24. */
  discountPct: number | null
  /** The offer's end: an ISO date when the page gives one, else the page's own words ("in 5 days"). */
  endsAt: string | null
}

export const emptyOffer = (price: number | null = null): Offer => ({
  price,
  listPrice: null,
  discountPct: null,
  endsAt: null,
})

/** Reads older than this are not current prices, for shops that publish no offer at all. */
export const STALE_AFTER_HOURS = 6

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null
  if (typeof v !== 'string') return null
  const n = Number(v.replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}

/** The first schema.org Offer on the page, as a plain object. */
function ldOffer(html: string): Record<string, unknown> | null {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (const m of html.matchAll(re)) {
    let parsed: unknown
    try {
      parsed = JSON.parse(m[1].trim())
    } catch {
      continue
    }
    const stack: unknown[] = [parsed]
    let guard = 0
    while (stack.length && guard++ < 200) {
      const node = stack.pop()
      if (Array.isArray(node)) {
        stack.push(...node)
        continue
      }
      if (typeof node !== 'object' || node === null) continue
      const obj = node as Record<string, unknown>
      if (obj.offers) {
        const first = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers
        if (typeof first === 'object' && first !== null) return first as Record<string, unknown>
      }
      stack.push(...Object.values(obj))
    }
  }
  return null
}

/** A price inside markup that carries HTML comments between the currency and the digits. */
const priceAfter = (html: string, re: RegExp): number | null => {
  const m = re.exec(html)
  return m ? num(m[1]) : null
}

/**
 * Read the offer off a product page.
 *
 * The percentage and the end date are read from the page's text because that is where
 * most Egyptian shops put them: Carrefour renders "24% OFF" and "Ends in 5 days" as
 * spans, and its schema.org offer carries neither. The schema.org end date is read
 * first when it exists, since a date is worth more than "in 5 days".
 */
export function readOffer(html: string, price: number | null = null): Offer {
  const off = ldOffer(html)
  const ldPrice = num(off?.price)
  const validUntil = typeof off?.priceValidUntil === 'string' ? off.priceValidUntil.trim() : null
  const ldList = num(off?.highPrice) ?? num(off?.listPrice)

  const pct = /(\d{1,2})\s*%\s*(?:OFF|off|خصم)/.exec(html)?.[1]
  const endsIn = /Ends?\s+in\s+(\d+)\s*days?/i.exec(html)?.[1]
  const struck = priceAfter(
    html,
    /(?:line-through|strike|old-price|was-price)[^>]*>[\s\S]{0,120}?(?:EGP|E£|ج\.م)?(?:<!--[\s\S]{0,40}?-->\s*)*([\d,]+\.\d{2})/i,
  )
  return {
    price: price ?? ldPrice,
    listPrice: ldList ?? struck,
    discountPct: pct == null ? null : Number(pct),
    endsAt: validUntil ?? (endsIn == null ? null : `in ${endsIn} days`),
  }
}

/**
 * Why this read cannot be the offer the page showed before, or null when it can.
 *
 * Only fields both reads state are compared. A field one read lacks is not evidence
 * of a change, and inventing a conflict there would reject a good price.
 */
export function staleReason(prev: Offer, cur: Offer): string | null {
  if (prev.discountPct != null && cur.discountPct != null && prev.discountPct !== cur.discountPct)
    return `the page said ${prev.discountPct}% off before and ${cur.discountPct}% off now`
  if (prev.endsAt && cur.endsAt && prev.endsAt !== cur.endsAt)
    return `the offer ended ${prev.endsAt} before and ${cur.endsAt} now`
  if (prev.listPrice != null && cur.listPrice != null && Math.abs(prev.listPrice - cur.listPrice) > 0.02)
    return `the struck price was ${prev.listPrice} before and ${cur.listPrice} now`
  return null
}

export interface TimedRead {
  url?: string | null
  at?: string | null
  shop?: string | null
  offer?: Offer | null
}

export interface StaleRead<T> {
  row: T
  /** stale: the two reads disagree about the offer. superseded: they agree, this is the older one. */
  kind: 'stale' | 'superseded'
  why: string
}

/**
 * The general detector: the same URL, read twice, saying different things.
 *
 * This works at every shop, whether or not it publishes an offer, and it needs no
 * knowledge of which read is the stale one - only that both cannot be current. The
 * earlier read is the one rejected, and the newest read of that URL is kept.
 */
export function markStaleReads<T extends TimedRead>(rows: T[]): { fresh: T[]; stale: StaleRead<T>[] } {
  const byUrl = new Map<string, T[]>()
  for (const r of rows) {
    const url = r.url?.trim()
    if (!url) continue
    byUrl.set(url, [...(byUrl.get(url) ?? []), r])
  }
  const staleRows = new Set<T>()
  const stale: StaleRead<T>[] = []
  for (const reads of byUrl.values()) {
    if (reads.length < 2) continue
    const ordered = [...reads].sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')))
    for (let i = 1; i < ordered.length; i++) {
      const prev = ordered[i - 1]
      const cur = ordered[i]
      // One row per URL: the newest reading is the price, and the older one is dropped
      // whether or not it disagrees. Keeping both would put the same product in the
      // ledger twice and count one shop twice in a comparison.
      const why = prev.offer && cur.offer ? staleReason(prev.offer, cur.offer) : null
      staleRows.add(prev)
      stale.push({
        row: prev,
        kind: why ? 'stale' : 'superseded',
        why: why ?? `read again at ${String(cur.at ?? 'a later time')}`,
      })
    }
  }
  return { fresh: rows.filter((r) => !staleRows.has(r)), stale }
}

/**
 * Did the page's own offer end before the page was read?
 *
 * Read this as a record, not a verdict. Measured on Noon, 7 Dec 2026: 15 of 16 pages
 * that showed an already-expired end date still showed the same date when read again
 * two hours later, at the same price, and one had rolled to the next day. So an expired
 * end date is usually the shop publishing stale offer data of its own, and only rarely
 * our page being old. That is why this is counted and shown rather than used to reject:
 * rejecting on it would have thrown away 15 sound rows to catch 1.
 *
 * Noon states an offer end date in its schema.org offer. A page read at 02:32Z that
 * says the offer ended at 23:59Z the night before is showing an expired offer, which
 * means the page itself is older than the read: either the shop leaves expired offers
 * up, or the page came from a cache. Either way the price is not a current offer, and
 * the page says so about itself.
 */
export function endedBeforeRead(offer: Offer | null | undefined, at: string | null | undefined): boolean {
  if (!offer?.endsAt || !at) return false
  // A date with no time means the end of that day, not midnight at its start: noon
  // publishes "2026-12-06" for an offer that runs until 23:59 that night.
  const endsAt = /^\d{4}-\d{2}-\d{2}$/.test(offer.endsAt) ? `${offer.endsAt}T23:59:59.999Z` : offer.endsAt
  const end = Date.parse(endsAt)
  const read = Date.parse(at)
  if (!Number.isFinite(end) || !Number.isFinite(read)) return false
  return end < read
}

/** Hours since a read, or null when the row carries no time. */
export function ageHours(at: string | null | undefined, now: Date = new Date()): number | null {
  if (!at) return null
  const t = Date.parse(at)
  if (!Number.isFinite(t)) return null
  return Math.round(((now.getTime() - t) / 3_600_000) * 10) / 10
}

/**
 * How much of the offer filter is actually armed, measured on the reads in hand.
 * A filter that catches three shops out of nine is worth having, and worth saying
 * out loud as three out of nine.
 */
export function offerCoverage(rows: TimedRead[]): {
  shops: number
  discount: number
  endsAt: number
  either: number
} {
  const byShop = new Map<string, { discount: boolean; endsAt: boolean }>()
  for (const r of rows) {
    if (!r.shop) continue
    const cur = byShop.get(r.shop) ?? { discount: false, endsAt: false }
    if (r.offer?.discountPct != null) cur.discount = true
    if (r.offer?.endsAt) cur.endsAt = true
    byShop.set(r.shop, cur)
  }
  const all = [...byShop.values()]
  return {
    shops: all.length,
    discount: all.filter((s) => s.discount).length,
    endsAt: all.filter((s) => s.endsAt).length,
    either: all.filter((s) => s.discount || s.endsAt).length,
  }
}
