/**
 * What may enter the ledger, and what is refused out loud.
 *
 * A row is one shop's price for one product, and a price without a page behind it is
 * not a price: it cannot be re-read, argued with, or corrected. A price without the time
 * it was read is the same problem one step later - a number nobody can check against
 * anything - so both are refused. A row missing its URL, its read time, its title or its
 * shop is rejected with a reason and recorded, not dropped.
 *
 * The same rule covers where the number came from. A price taken off a search page, or
 * never confirmed against a page at all, is not a price the shop is standing behind:
 * those rows are refused with their own reasons rather than printed beside rows that
 * were read off a product page.
 *
 * A price from the shop's own API is kept, and kept apart. It is a real reading of the
 * shop's own data, and where it disagrees with the page that disagreement is the most
 * useful thing in the row - but it is not a page price, so it carries its own status
 * and is counted in its own column instead of being mixed in with the rest.
 *
 * This exists because one did get in. Metro, query "Persil powder 2.5kg", 199.95, no
 * product URL: Metro returned no matching listing at the re-check, the price kept its
 * number and lost its page, and the builder filtered the row out silently. A silently
 * missing row is indistinguishable from a row that never existed, which is how a
 * ledger stops being trustworthy without anyone noticing.
 */

export type RejectionReason =
  | 'no url'
  | 'no title'
  | 'no shop'
  | 'no read time'
  | 'no page read'
  | 'search page only'
  | 'stale'
  | 'superseded'

export interface RejectedRow {
  reason: RejectionReason
  shop: string | null
  price: number | null
  query: string | null
  row: Record<string, unknown>
}

export interface Partition<T> {
  accepted: T[]
  rejected: RejectedRow[]
}

export function partitionRows<
  T extends {
    url?: string | null
    productTitle?: string | null
    shop?: string | null
    price?: number | null
    q?: string | null
    at?: string | null
    verified?: string | null
    confirmed?: boolean
  },
>(
  rows: T[],
): Partition<T> {
  const accepted: T[] = []
  const rejected: RejectedRow[] = []
  for (const row of rows) {
    // No page comes before no title: a row without a URL is unverifiable whatever else
    // it carries, and that is the failure this exists to make visible.
    const reason: RejectionReason | null = !row.shop
      ? 'no shop'
      : !row.url || !row.url.trim()
        ? 'no url'
        : !row.at || !String(row.at).trim()
          ? 'no read time'
          : !row.productTitle
            ? 'no title'
            : !row.verified || row.verified === 'none'
              ? 'no page read'
              : row.verified.startsWith('page adopted')
                ? 'search page only'
                : null
    if (reason) {
      rejected.push({ reason, shop: row.shop ?? null, price: row.price ?? null, query: row.q ?? null, row: row as unknown as Record<string, unknown> })
      continue
    }
    accepted.push(row)
  }
  return { accepted, rejected }
}
