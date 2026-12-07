# Seoudi: why its prices are API ONLY

Written 2026-12-07 so nobody has to derive it twice. Five rows in the ledger come
from Seoudi's own API rather than from its pages, and they carry the dagger for
that reason. This is what the dagger means and what it would take to remove it.

## The catalogue answers without an area

- GraphQL endpoint: `https://mcprod.seoudisupermarket.com/graphql` (the site's own
  Nuxt config, `apiURL`).
- `{ storeConfig { store_code store_name locale base_currency_code } }` answers
  `default` / `Default Store View` / `en_US` / `EGP`.
- A product query returns `price_range.minimum_price.final_price.value` with no
  area, no cookie and no session. That is where the five API ONLY rows came from,
  and it is the shop's own price for the same pack.

## The page does not

- `https://seoudisupermarket.com/en/<url_key>` is a Nuxt shell, ~1 MB, server
  rendered (`serverRendered: true`) but with no price in the HTML. The price is
  fetched client-side after a delivery area is chosen.
- The header has an `AreaSwitcher` with a `Branch` and a `District`. The area is
  chosen in the browser; nothing in the server-rendered HTML names the areas,
  districts or the cookie the choice is stored in.
- Magento's store-code route is closed: sending `Store: en`, `ar`, `eg` or `cairo`
  returns HTTP 500. `default` is the only store, so there is no area-scoped store
  to ask instead.

## What page verification would take

A rendered session (cloud browser): open the site, pick a delivery area in the
switcher, then read each product page and record the price with its URL and read
time. That is one session per area, then a page per product. It upgrades
provenance; it adds no comparisons, because the API already gives the same
numbers.

Until then the rows stay API ONLY. An API price with a dagger and a note naming
the endpoint is honest; a page-verified tick it did not earn would not be.
