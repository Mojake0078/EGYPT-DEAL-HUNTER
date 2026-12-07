# What we took from other price-intelligence projects

Written after the first overnight sweep, when four numbers turned out to be wrong
for four different reasons: an API that was stale on a sold-out item, a marketplace
seller at three times the shop's price, a pack of six compared against a single
litre, and a television bundled with a wall mount.

Three projects were read for this. The point is not to admire them but to say what
we adopt, what we deliberately do not, and which parts of this repo are ours.

## jez500/pricebuddy

Self-hosted, open source, closest in shape to what we are building: a product is
tracked across stores and across several listings of the same marketplace.

Take:
- **Availability as states, not a boolean**: in stock, pre-order, back order,
  special order, out of stock, discontinued. A boolean cannot say "this price
  cannot be paid today" and that is the distinction that produced our worst number
  of the night. Adopted in `libs/egypt-price-scraper/src/availability.ts`.
- **Several listings of one product per shop.** We already had this; it is the
  reason identity has to work per listing rather than per shop.
- **Compare at the checkout price** (tax and shipping included) where the shop
  states them. Not adopted yet: our shops quote shelf prices and delivery is a
  separate step. Recorded as a gap, because a 20 EGP delivery fee can beat a 5 EGP
  price difference.

Do not take: it has no seller identity, so it cannot tell a marketplace seller
from the shop, and no offer-level record at all. It also assumes a single user's
watchlist rather than a market-wide comparison.

## Keepa Marketplace Offer Object

The mature model of an *offer* rather than a *listing*: seller, condition,
Prime/FBA flags, shipping, stock, and a `lastSeen` timestamp, with near-identical
offers deduplicated keeping the cheapest and the duplicates preserved separately.

Take:
- **An offer is per seller.** Our row is per shop, which is why a third-party
  seller at 3.1x could sit in the same table as the shop's own price. Partly
  adopted: `seller` and the `third-party-seller` outlier kind.
- **Freshness per offer.** Every offer carries when it was last seen, and stale
  offers are excluded rather than shown. We have `recordedAt` per row; we do not
  yet have a rule that drops a row whose read is too old to trust.
- **Dedupe by seller, condition and shipping**, not by title. This is the correct
  definition and our data cannot currently express it, because we do not record
  condition and shipping per offer. Recorded as a gap.

Do not take: it is Amazon-only and a paid API. Its ranking of offers is Amazon's
own, which is exactly the first-party bias we are trying to see past.

## ahmedoshelmy/egypt-price-scraper

The upstream library this repo vendors. A listing is `source`, `store`, `title`,
`url`, `price`, `rating`, `ratingCount`, `sold`, `via`, and a source outcome of
`found`, `none`, `failed` or `blocked`.

Take: the shop registry and the per-shop parsers, which are the tedious part and
are good.

What upstream does not have: seller identity, stock state beyond a `sold` note,
offer freshness, product identity, or a confirmation step against the product page.

## What is ours, and must not be overwritten on a rebase

These modules are not in upstream and are the part of this repo that learned
tonight's lessons:

- `libs/egypt-price-scraper/src/identity.ts` - brand, model, size, variant; decides
  whether two listings are the same product. Nothing upstream has this.
- `libs/egypt-price-scraper/src/confirm.ts` - reads a product's own price block
  (schema.org offer, price meta, Amazon buy box), and returns nothing rather than a
  number it cannot source.
- `libs/egypt-price-scraper/src/availability.ts` - the availability states.
- `libs/egypt-price-scraper/src/outlier.ts` - four kinds of not-a-comparison, each
  with what a shopper should do about it.
- `libs/egypt-price-scraper/src/browser.ts` and `tools/browser-fetch/` - the
  Playwright path, built to prove the shop block was the datacenter IP and not the
  browser. Unused by the sweep, kept because the proof matters.
- `tools/build-ledger.mts` and `data/ledger.jsonl` - the committed record and its
  builder.

## Adopt next, in this order

1. Drop rows whose read is older than a stated age, Keepa's `lastSeen` lesson.
2. Record condition and shipping per offer, then dedupe offers by seller,
   condition and shipping.
3. Compare at checkout price where the shop states delivery.
