# ADR 0005: Explicit three-state stock status

## Decision
Product stock is represented as `in_stock`, `out_of_stock`, or `unknown` across the scraper, gRPC contract, RabbitMQ event, API and web types.

Only an explicit `in_stock` result is eligible for cheapest-offer ranking and price-drop alerts. Unknown values are not interpreted as available.

The scraper library's `sold` field is not a stock signal by itself. The adapter accepts only a small set of unambiguous availability phrases; sales counts, nulls and unfamiliar text remain unknown.

## Compatibility
The existing protobuf `in_stock` field remains at field number 5. The new enum field `stock_status` is additive at field number 6. Older publishers and stored JSON offers remain readable through a conservative legacy fallback. New scraper output always sends the explicit status.

## Consequences
- Prevents ambiguous sales metadata from creating false in-stock offers or price alerts.
- Unknown stock may reduce the number of offers shown until a shop provides a clear availability signal.
- The database already stores offer payloads as JSONB, so no destructive schema migration is required.

## Where each shop states availability
A shop's page is the only source of stock, read by that shop's parser into the listing's
`stock` field. The `sold` note stays as a secondary signal for shops that print one.

| Shop | In stock | Out of stock | Otherwise |
| --- | --- | --- | --- |
| Amazon.eg | a buy-box price (`a-price-whole`), or "Only N left in stock - order soon." | "No featured offers available", "Currently unavailable" | unknown |
| Noon | the product payload's `is_buyable:!0` flag | `is_buyable:!1`, or an "Out of stock" marker | unknown |
| Jumia | a card with an add-to-cart button | an `oos` card | unknown |

Amazon's "400+ bought in past month" is a sales count and never resolves to in stock.
Noon prints no availability text at all, so a box without the payload flag is unknown.
Pricena relays carry no markup we trust and stay unknown unless their note is explicit.

Before this change stock was derived from `sold` alone, which on Amazon.eg and Noon never
carried an availability phrase: every live listing came out unknown, `lowest` was always
null, and the web UI showed "No confirmed in-stock offer" for every watch.
