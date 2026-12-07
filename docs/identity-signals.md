# Two ways to identify a product that these shops do not offer

Measured on 7 Dec 2026, between 03:52 and 03:58 EET, by opening the product pages
already in the ledger and reading their structured data. Both routes were tested
because both would be better than matching on the title. Both are closed. The numbers
are here so nobody spends another night on them.

## 1. Barcode (GTIN): not published. 0 of 25.

Twenty-five product pages across nine shops, JSON-LD `Product` blocks parsed, looking
for `gtin13`, `gtin14`, `gtin12` or `gtin`.

**Zero pages published one**, including products that certainly have a barcode: Ariel
8 kg, Domty Istanbolly cheese 500 g, Logitech G102. `mpn` was empty on 25 of 25 as well.

What is published: `sku`, on HyperOne, Noon, B.TECH, Kimostore and Raya, but a shop's
own SKU is internal to that shop and matches nothing at another shop. `brand` is
published (see below).

Reopens if: a shop starts publishing GTIN in JSON-LD, or we ingest a barcode source
(a GS1 lookup or a shop feed) that is keyed by something other than the title.

## 2. Brand from the page as a mismatch flag: 12 flags, 0 of them real.

The idea: take `brand` from the page's JSON-LD and flag a row when it disagrees with the
brand in the query or the title. Measured over all 87 ledger rows, 86 fetched.

| Measure | Count |
| --- | --- |
| Pages fetched | 86 of 87 (one fetch failed) |
| Pages publishing a brand | 64 (74%) |
| Amazon pages with no JSON-LD `Product` at all | 19 of 19 |
| Spinneys pages publishing a brand | 4 of 7 |
| Flags against the query brand | 12 |
| Flags against the title brand | 13 |
| **Flags that were a real wrong product** | **0** |

Every flag was noise, in three kinds:

- **The distributor, not the brand.** HyperOne publishes `Mobaco` on 10 of 10 rows: on a
  Domty cheese, a Juhayna milk, an Ariel powder, a Samsung television. The field carries
  no product information at all there, so it would flag HyperOne's whole catalogue.
- **The marketplace.** Homzmart publishes `Homzmart` as the brand of a Tornado fan.
- **Normalisation.** Noon publishes `Head & Shoulders` where the query says
  `head and shoulders`. A flag that fires on an ampersand is not a flag.

A fourth kind shows up only against the title: `Crystal` means Crystal sunflower oil and
also Samsung's Crystal UHD panel, so the brand comparison flags televisions as wrong.

Rows with no brand: 22 of 86 (26%), 19 Amazon and 3 Spinneys. Had this gone ahead, "no
brand signal" would have been an explicit third state and never counted as agreement.

Reopens if: the brand is read only from shops that publish a product brand rather than a
distributor's (which needs a per-shop allow-list, itself a maintenance cost), **and** a
real mismatch is known to exist that the flag would have caught. The one known case, a
Tradinggoo television under a Samsung query, is not in the ledger and Homzmart's brand
field would probably not have caught it either.

## What this leaves

Identity stays where it is: brand list, model code, size and variant, read from the
title. That is a heuristic and it under-merges on purpose (see
`docs/unit-price-notes.md` for the Bukhoor/BUKHOUR2 split). Neither structured field the
shops publish does better, and now that is a measurement rather than a guess.
