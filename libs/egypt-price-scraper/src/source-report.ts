/**
 * What each shop answered, said out loud.
 *
 * A shop that blocks us and a shop that had no matching product both leave the
 * ledger empty. Read only as prices, they are the same nothing: the shop quietly
 * disappears from the comparison. This module keeps the difference - blocked,
 * failed, or never asked - so a missing shop is a named line in the report and
 * never an absence nobody notices.
 */

/** One sweep line: what one query asked, and how each shop answered it. */
export interface SourceLine {
  q?: string
  /** Shops whose answer was a refusal (403, challenge, empty page). */
  blocked?: string[]
  /** Shops that could not be reached at all (timeout, HTTP error, cut-off page). */
  failed?: string[]
  /** The full outcome rows, when the sweep kept them. Preferred over the two lists above. */
  sources?: { source: string; status: string; error?: string }[]
}

export type AnswerStatus = 'blocked' | 'failed'

export interface ShopAnswer {
  shop: string
  status: AnswerStatus
  /** How many queries ended in this answer. */
  queries: number
  /** The last reason given, so the report can say why and not only that. */
  error: string | null
}

export interface SourceReport {
  blocked: ShopAnswer[]
  failed: ShopAnswer[]
  /** Shops in the registry that no sweep line mentions: never asked, which is its own fault. */
  missing: string[]
  queries: number
}

/** Fold the sweep's per-query answers into one line per shop, blocked first. */
export function sourceReport(lines: SourceLine[], knownShops: string[] = []): SourceReport {
  const seen = new Map<string, ShopAnswer>()
  const bump = (shop: string, status: AnswerStatus, error?: string) => {
    const cur = seen.get(shop)
    if (cur) {
      cur.queries += 1
      if (error) cur.error = error
      return
    }
    seen.set(shop, { shop, status, queries: 1, error: error ?? null })
  }
  for (const line of lines) {
    if (line.sources?.length) {
      for (const s of line.sources) {
        if (s.status === 'blocked' || s.status === 'failed') bump(s.source, s.status, s.error)
      }
      continue
    }
    for (const shop of line.blocked ?? []) bump(shop, 'blocked')
    for (const shop of line.failed ?? []) bump(shop, 'failed')
  }
  const all = [...seen.values()].sort((a, b) => b.queries - a.queries || a.shop.localeCompare(b.shop))
  return {
    blocked: all.filter((a) => a.status === 'blocked'),
    failed: all.filter((a) => a.status === 'failed'),
    missing: knownShops.filter((s) => !seen.has(s)),
    queries: lines.length,
  }
}

/** The one-line summary a build prints: named, counted, with the reason attached. */
export function describeAnswers(r: SourceReport): string {
  const part = (a: ShopAnswer[]) =>
    a.length
      ? a.map((x) => `${x.shop} (${x.queries} queries${x.error ? `: ${x.error}` : ''})`).join(', ')
      : 'none'
  return [
    `blocked: ${part(r.blocked)}`,
    `failed: ${part(r.failed)}`,
    r.missing.length ? `never asked: ${r.missing.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' | ')
}
