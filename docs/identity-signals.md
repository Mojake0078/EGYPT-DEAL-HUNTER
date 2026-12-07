# Two ways to identify a product that these shops do not offer

Measured on 7 Dec 2026, between 03:52 and 04:00 EET, by opening every product page in
the ledger and reading its structured data. Both routes were tested because both would
be better than matching on the title. Both are closed. The numbers are here so nobody
spends another night on them.

Sample: the 87 rows of the committed ledger, 87 pages fetched. One further row exists in
the working ledger and has no page at all - Metro, query "Persil powder 2.5kg", 199.95,
where Metro returned no matching listing at the re-check, so it carries no URL and is
excluded from the committed ledger. That is a price with no page behind it, not a shop
that failed to load, and it is the reason the two counts differ by one.

## 1. Barcode (GTIN): not published. 0 of 25.

Twenty-five product pages across nine shops, JSON-LD `Product` blocks parsed, looking for
`gtin13`, `gtin14`, `gtin12` or `gtin`.

**Zero pages published one**, including products that certainly have a barcode: Ariel
8 kg, Domty Istanbolly cheese 500 g, Logitech G102. `mpn` was empty on 25 of 25 as well.

What is published: `sku`, on HyperOne, Noon, B.TECH, Kimostore and Raya, but a shop's own
SKU is internal to that shop and matches nothing at another shop.

Reopens if: a shop starts publishing GTIN in JSON-LD, or we ingest a barcode source (a
GS1 lookup or a shop feed) keyed by something other than the title.

## 2. Brand from the page as a mismatch flag: 12 flags, 0 of them real

The idea: take `brand` from the page's JSON-LD and flag a row when it disagrees with the
brand in the query or the title. Measured over all 87 ledger rows.

| Measure | Count |
| --- | --- |
| Pages fetched | 87 of 87 |
| Pages publishing a brand | 65 (75%) |
| Pages publishing no JSON-LD `Product` at all | 19, all Amazon |
| Spinneys pages publishing a brand | 4 of 7 |
| Flags against the query brand | 12 |
| Flags against the title brand | 13 |
| **Flags that were a real wrong product** | **0** |

### The field is polluted at the source, not misread by us

Three shops, three different meanings for the same field:

| Shop | What `brand` holds | On |
| --- | --- | --- |
| HyperOne | the distributor, `Mobaco` | 10 of 10 rows, including a Domty cheese, a Juhayna milk, an Ariel powder and a Samsung television |
| Homzmart | the marketplace, `Homzmart` | 1 of 1 row, a Tornado fan |
| Amazon | nothing: no JSON-LD `Product` block at all | 19 of 19 rows |

So the remaining flags are not evidence of a wrong product, they are the field saying
something else: a normalisation artefact (`Head & Shoulders` against `head and
shoulders`), and, against the title only, `Crystal` meaning Crystal sunflower oil as well
as Samsung's Crystal UHD panel.

A matching rule built on this field would be working on a field whose meaning changes per
shop, which is a fault in the source rather than in the matching logic.

### The rows with no brand

22 of 87 (19 Amazon and 3 Spinneys). These are **not** "no signal about the product": they
are **the source does not publish the field**. The first says the product is unknown; the
second says the shop's page is cut short. Any future rule that treats the two as the same
would be wrong in the direction of silence.

### The case that would have justified the feature, and kills it

A Tradinggoo television once entered the ledger under a Samsung query and was caught only
after confirmation. It would have failed the brand flag for two reasons: the brand field
is not the product's brand (Homzmart publishes the marketplace, HyperOne the distributor),
and the row is no longer in the ledger, so the flag could not even be tested against it.
The one case that motivates the feature is the one that shows the feature would not catch
it.

Reopens if: the brand is read only from shops that publish a product brand rather than a
distributor's or a marketplace's (a per-shop allow-list, itself a maintenance cost), **and**
a real mismatch is known to exist that the flag would have caught.

## What this leaves

Identity stays where it is: brand list, model code, size and variant, read from the title.
That is a heuristic and it under-merges on purpose (see `docs/unit-price-notes.md` for the
Bukhoor/BUKHOUR2 split). Neither structured field the shops publish does better, and now
that is a measurement rather than a guess.
