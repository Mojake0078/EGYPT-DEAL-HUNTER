# Price per kilo, per litre, per piece

A pack price answers the wrong question. Ariel Lavender 4.5 kg at 339.95 looks like
the cheap option next to 8 kg at 479.95, until you divide: 75.54 a kilo against
59.99. **The cheaper-looking pack costs 25.9% more per kilo.** Noon prints this on
its own listings ("8kg | EGP 65.43/kg"); a comparison that does not is pointing
shoppers at the dearer pack and calling it a saving.

`libs/egypt-price-scraper/src/unitprice.ts` normalises a size written in a shop
title into kilos, litres or pieces, divides the price by it, and groups packs of one
product into a family so the sizes can be ranked against each other.

## The four conditions this was built under

1. **A size we cannot read is never guessed.** The row keeps its pack price, gets
   `unitPrice: null` and `unsized: true`. Nothing is inferred from a similar listing.
2. **The shop's own words always sit beside the normalised size.** Every row carries
   `sizeRaw` (`"8K"`, `"4.5 Kg"`, `"6 x 1L"`) whether or not parsing succeeded, so a
   misread is findable by comparing the two strings.
3. **Coverage is a number to attack, not to accept.** See below: the honest figure is
   40 of 40, not 43 of 87.
4. **Unit-ranked and pack-ranked rows never share one ordering.** `rankByUnit()`
   returns `{ ranked, unsized }` as two lists, and
   `data/unit-price-families.json` stores them under separate keys.

## What the sizes actually look like

| Rows | Unit price | Why |
| --- | --- | --- |
| 40 | yes | grocery, personal care, household: sold by weight, volume or count |
| 47 | no | 26 electronics, 11 appliances, 10 phones: a 55-inch television has no pack size to publish |

Every one of the 40 goods rows now carries a usable size. The earlier measurement of
"43 of 87" was two of our own faults, not the shops':

- **We were not reading the ways shops write a size.** HyperOne writes eight kilos of
  detergent as `8K`. Amazon writes `1 L (Pack of 1)` and Noon `1L (Pack of 6)`, where
  the pack count is part of the size. All three parsed as nothing on the first pass.
- **We were counting televisions as unsized.** A TV is not a shop failing to publish a
  size; it is a product that does not have one. Those 47 rows are `unitComparable: false`,
  which is a different fact from `unsized: true`.

### Goods rows by shop, sized / unsized

| Shop | Goods rows | Sized | Unsized |
| --- | --- | --- | --- |
| amazon.eg | 10 | 10 | 0 |
| noon | 9 | 9 | 0 |
| hyperone | 8 | 8 | 0 |
| spinneys | 7 | 7 | 0 |
| metro | 6 | 6 | 0 |

No shop in this set fails to publish a size once the title is read properly. That is
the answer to "which shops are the ones not publishing a size": **none of these five**.
It is not evidence about B.TECH, Raya, Dream2000, Kimostore, Elbadr or Homzmart, which
have no grocery rows in the ledger at all, so nothing here says whether their grocery
listings carry sizes. Those six shops sell only electronics, appliances and phones in
this data.

## Families: where the pack price misleads

Six families hold more than one pack size. Two of them have a pack trap, where the
cheapest pack is not the cheapest wash:

| Family | Cheapest pack | Cheapest per unit | Gap |
| --- | --- | --- | --- |
| Ariel Lavender | 339.95 for 4.5 kg, Metro | 59.99/kg for 8 kg, Spinneys | **+25.9%** |
| Ariel Bukhoor | 389.99 for 4.5 kg, Amazon | 59.88/kg for 8 kg, Amazon | **+44.7%** |
| Persil | 523.45 for 8 kg, Noon | 65.43/kg, same row | none |
| Downy Valley Dew | 99.95 for 1 L, Spinneys | 99.95/l, same row | none |
| Juhayna | 50.95 for 1 L, HyperOne | 50.95/l, same row | none |
| Crystal sunflower oil | 123.50 for 1 L, HyperOne/Spinneys | 123.50/l, same row | none |

Both gaps are within one shop as well as across shops (Amazon sells the 4.5 kg and the
8 kg Bukhoor), so the gap is the pack size, not a shop being expensive.

## Known limits

- **Family grouping is a heuristic and it splits on spelling.** One shop writes
  `Bukhoor`, another `BUKHOUR2`, so those two rows fall into different families instead
  of ranking against each other. A split is visible; a wrong merge would be silent, so
  the tokeniser is tuned to under-merge. A test pins the current behaviour.
- **Small volumes read oddly per litre.** A 50 ml roll-on at 88.95 is 1,779/l. The
  arithmetic is right and the ranking inside a family is still valid, but a per-litre
  figure on a 50 ml item is not a number to show a shopper on its own. Presentation
  should pick the unit a person would use (per 100 ml under a litre), which is not done
  yet.
- **A unit price does not fix a marketplace seller.** Noon's Persil 8 kg at 2,417.94 is
  the same product at 302.24/kg; the outlier module flags it as a third-party seller,
  and that flag has to be applied before the unit ranking is shown, not after.
- **The size comes from the title.** If a shop puts the real size in a variant selector
  and the title carries a generic one, we read the title and would be wrong. Nothing in
  the ledger shows this happening, but nothing detects it either.
