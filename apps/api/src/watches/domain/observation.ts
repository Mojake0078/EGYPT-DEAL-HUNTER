import type { StockStatusName } from '@price-watch/contracts'
import type { Piastres } from './money'
import { isExactMatch } from './match-quality'
export interface Offer {
  shop: string
  title: string
  pricePiastres: Piastres
  url: string
  stockStatus?: StockStatusName
  /** Legacy field retained for previously stored offers and old event publishers. */
  inStock: boolean
}
export type ShopStatus = 'found' | 'none' | 'failed' | 'blocked'
export interface ShopOutcome {
  shop: string
  status: ShopStatus
  error?: string
}
export const MIN_ANSWERING_SHOPS = 2
export interface ObservationSnapshot {
  id: string
  watchId: string
  checkId: string
  observedAt: Date
  offers: Offer[]
  shops: ShopOutcome[]
  /** Cheapest in-stock offer for the product asked for; a near match only when nothing exact is available. */
  lowest: Offer | null
  /** Cheapest in-stock near match ("gel equivalent to 8kg powder", a bundle), kept apart from the answer. */
  cheapestNear: Offer | null
  healthy: boolean
  dropReasons: string[]
}
/** Unknown stock is never treated as available. Only explicit IN_STOCK (or legacy true) can rank or alert. */
export class Observation {
  private constructor(private readonly state: ObservationSnapshot) {}
  static fromCheck(input: {
    id: string
    watchId: string
    checkId: string
    observedAt: Date
    offers: Offer[]
    shops: ShopOutcome[]
    /** What the watch asked for; the closest product wins over a cheaper near match. */
    query?: string
  }): Observation {
    const answered = input.shops.filter((s) => s.status === 'found' || s.status === 'none').length
    const failed = input.shops.length - answered
    const healthy = answered >= MIN_ANSWERING_SHOPS && failed * 2 <= input.shops.length
    const available = input.offers
      .filter(
        (o) =>
          (o.stockStatus === 'in_stock' || (o.stockStatus === undefined && o.inStock)) &&
          Number.isInteger(o.pricePiastres) &&
          o.pricePiastres > 0,
      )
      .sort((a, b) => a.pricePiastres - b.pricePiastres)
    const exact =
      input.query === undefined ? available : available.filter((o) => isExactMatch(o.title, input.query!))
    const near =
      input.query === undefined ? [] : available.filter((o) => !isExactMatch(o.title, input.query!))
    // The product asked for comes first; among exact matches the cheapest. A cheaper
    // near match ("gel equivalent to 8kg powder") never becomes the headline.
    const lowest = exact[0] ?? near[0] ?? null
    const cheapestNear = near.length && lowest !== near[0] ? near[0] : null
    return new Observation({ ...input, lowest, cheapestNear, healthy, dropReasons: [] })
  }
  static restore(snapshot: ObservationSnapshot): Observation {
    return new Observation({ ...snapshot })
  }
  get lowest(): Offer | null {
    return this.state.lowest
  }
  get cheapestNear(): Offer | null {
    return this.state.cheapestNear
  }
  get healthy(): boolean {
    return this.state.healthy
  }
  get observedAt(): Date {
    return this.state.observedAt
  }
  flagDrop(reasons: string[]): void {
    this.state.dropReasons = [...reasons]
  }
  snapshot(): ObservationSnapshot {
    return { ...this.state, offers: [...this.state.offers], shops: [...this.state.shops] }
  }
}
