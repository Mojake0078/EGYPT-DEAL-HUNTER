# When the reader fails and the page is fine

Two findings from the night of 7 Dec 2026, kept together because they are one lesson.

## Carrefour: a 200 with a 53-byte body

All five Samsung A56 256GB product URLs answered `200 OK` with

    <!DOCTYPE html>
    <html>
    <body>
    <p></p>
    </body>
    </html>

to a plain HTTP request, where the same URLs had returned product data earlier that night. The
page was not gone: opening the same URL in the cloud browser showed the product, the price
(28,139.00) and the seller ("Sold & Delivered by : Radio Talaat"). The server was serving a soft
block to the plain client, not a missing product.

## Dream2000: the price is on the page, the product block is gone

The iPhone 16 page was re-read at 06:16 to check an offer five hours old. The page text still
showed `LE 69,990` and `compareAtPrice 84000`, but the `application/ld+json` Product object that
the earlier read had used was no longer in the HTML. A scraper that depends on that block would
report the page as having no product, and would be wrong about the page and right about itself.

## The rule

When a parse comes back empty, the honest sentence is "my reader got nothing", not "the page has
nothing". Before either is written, read the page's own text. If the text has the thing and the
structured data does not, the reader is what broke.

This is the same defect as a `null` field that means both "the page said nothing" and "nobody
looked": a value that resolves to the convenient reading instead of the true one. Rows now carry
`sellerRead` for that reason, and stock prints `المخزون مش مقروء` rather than an empty cell.
