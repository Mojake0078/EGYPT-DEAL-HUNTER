# Two ways to identify a product that these shops do not offer

Measured on 7 Dec 2026, between 03:52 and 04:00 EET, by opening every product page in
the ledger and reading its structured data. Both routes were tested because both would
be better than matching on the title. Both are closed. The numbers are here so nobody
spends another night on them.

Sample: the 87 rows of the committed ledger, 87 pages fetched.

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

## Open item: a row carrying a price and no URL

The working ledger holds one row that the committed ledger does not: **Metro, query
"Persil powder 2.5kg", 199.95, no product URL.** Metro returned no matching listing when
the row was re-checked, so the price kept its number and lost its page.

This is not a shop that failed to load and it is not a footnote to a row count. It is the
ledger accepting a price with nothing behind it, which is the one thing a price ledger
cannot do. The row is unconfirmed and excluded from the committed file, so no comparison
uses it - but nothing in the builder refuses a row for having no URL, it only filters one
out silently. A price with no page should be a visible rejected row with a reason, not an
absence.

**Fixed on `feat/unit-price`, commit `699b886` (PR #3):** `partitionRows()` now returns the
accepted rows and a rejected list with a reason (`no shop`, `no url`, `no title`), the
builder writes `data/rejected.jsonl` and prints the rejections, so this row appears as
`{"reason":"no url","shop":"metro","price":199.95,"query":"Persil powder 2.5kg"}` instead
of vanishing. Two deliberate breaks proved the test catches it: with the URL check removed
it fails `expected 'no url', actual 'no title'`; with the rejection removed it fails
`accepted 2, expected 1` and an empty rejected list.

## Are the prices themselves reproducible?

Ten rows of the committed ledger, every eighth row, each URL opened again at 04:01 EET and
its price read the same way the ledger read it.

**How the ten were chosen, honestly:** a fixed stride through `data/ledger.jsonl`, rows 3,
11, 19, 27, 35, 43, 51, 59, 67 and 75 - not random, and drawn from the committed file,
which by construction contains only rows that have a URL. So this check could never have
found the Metro row: it confirms that prices reproduce, and it says nothing about whether
rows without a page get in. Those are two different questions and the sample only answers
the first.

**Ten of ten returned exactly the ledger price.** No row had moved and no page had lost its
price block, across Amazon (buy box), Noon, Spinneys, Metro and Raya (JSON-LD).

So the ledger's numbers reproduce from their own URLs; the Metro row is a single row with
no URL rather than evidence that the file is unverifiable. A larger sample would be a
different claim - this is ten rows, and it is a spot check, not an audit.

## Conclusion: each shop presents a different layer of the same product

This is the finding that outlives the two closed routes. The three shops do not merely
publish the field badly; they publish a different layer of the product, and the field name
is the same for all three:

| Shop | The layer its data presents | Evidence |
| --- | --- | --- |
| HyperOne | a distributor's catalogue (`Mobaco` on every row) | 10 of 10 brand fields |
| Noon | the retailer's own offer **and** marketplace sellers in the same product page | the same 8 kg Persil is 523.45 from Noon and 2,417.94 from Dataflow Creative, both on noon.com |
| Homzmart | a marketplace (`Homzmart` as the brand of a Tornado fan) | 1 of 1 brand field |
| Amazon | no structured product layer at all; only the buy box | 0 of 19 pages carry a Product block |

So "the price at shop X" can mean the retailer's own offer, a third-party seller's asking
price, or an entry in a distributor's catalogue. Those are not the same kind of number, and
a comparison that puts them in one column is not like-for-like even when the product is
identical. It is the same lesson as the unit price and the outlier kinds, one layer down:
before the numbers can be compared, each row has to say what it is.

What this implies for the product, and what is not built yet: every row should carry the
layer it came from (retailer offer, marketplace seller, distributor catalogue), and a
comparison should refuse to rank across layers without saying so. The outlier module
already detects one case of it - a marketplace seller at three times the shop's own price -
but it detects it as an anomaly rather than as a property of the row.

## Per-shop layer, measured on the grocery shops (7 Dec, 04:19-04:21)

| Shop | What its product page carries | Layer |
| --- | --- | --- |
| Spinneys | no `seller` field, no "Sold by" line | the shop's own offer |
| Metro | no `seller` field, no "Sold by" line | the shop's own offer |
| Carrefour (`carrefouregypt.com/mafegy`) | no `seller` field, no "Sold by" line, every product URL carries `sellerId=0000` | the shop's own offer |
| Noon | `seller` field present and different per listing | **mixed**: the shop's own offer and marketplace sellers |

Noon, same product, same minute: **Crystal Sunflower Oil 1.6 L at 211.10 sold by "noon
Grocery", and at 340 sold by "Baladi"**. Two layers, one product, a 61% gap. Spinneys has
the same 1.6 L at 196.95 on its own page.

Caveat on Carrefour: one product page was opened (Crystal 2.2 L, EGP 252) and the URL
pattern read across the search results; not all seven prices were re-opened.

So the mixing is not theoretical and it is not spread evenly: three of these four shops are
single-layer and Noon is not. A comparison can rank Spinneys against Metro against
Carrefour as shop offers; the moment Noon is in the row it has to say which seller.

## What this leaves

Identity stays where it is: brand list, model code, size and variant, read from the title.
That is a heuristic and it under-merges on purpose (see `docs/unit-price-notes.md` for the
Bukhoor/BUKHOUR2 split). Neither structured field the shops publish does better, and now
that is a measurement rather than a guess.
