import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildComparisons, fieldState, isOwnStock, sellerNameKey, sellerOwnership, type LedgerRow } from '../src/comparison.js'

const row = (o: Partial<LedgerRow>): LedgerRow => ({
  product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H',
  url: 'https://example.test/p',
  shop: 'hyperone',
  price: 100,
  status: 'VERIFIED',
  stock: 'in_stock',
  recordedAt: '2026-12-07T04:50:24+02:00',
  outlier: null,
  ...o,
})

test('comparison: the same television at two shops is one comparison', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699 }),
    row({ shop: 'raya', price: 15199, seller: 'Raya Shop', product: 'Samsung U8000H 43 Inch 4K UHD Smart LED TV' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'raya')
  assert.equal(comparisons[0].cheapest.price, 15199)
  assert.equal(comparisons[0].priciest.shop, 'hyperone')
  assert.equal(comparisons[0].difference, 500)
  assert.equal(comparisons[0].differencePct, 3.3)
})

test('comparison: the 43 and the 55 are two products, never one price range', () => {
  // The same model at two sizes. Grouping them by "Samsung U8000H" would report a
  // saving that is only the size difference.
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({ shop: 'raya', price: 15199, seller: 'Raya Shop', product: 'Samsung U8000H 43 Inch 4K UHD Smart LED TV' }),
    row({ shop: 'hyperone', price: 22699, product: 'Samsung Mini LED TV - 55 Inch - Crystal UHD 4K - UA55U8000HGXXP' }),
    row({ shop: 'raya', price: 22129, seller: 'Raya Shop', product: 'Samsung U8000H 55 Inch 4K UHD Smart LED TV' }),
  ])
  assert.equal(comparisons.length, 2)
  const sizes = comparisons.map((c) => c.size).sort()
  assert.deepEqual(sizes, ['43inch', '55inch'])
  for (const c of comparisons) assert.equal(c.shopCount, 2)
})

test('comparison: a product nobody can buy is not the cheapest one', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 49.95, product: 'Domty Plus Istanbolly Cheese - 500g', stock: 'out_of_stock' }),
    row({ shop: 'metro', price: 54.95, product: 'Domty Plus Istanbolly Cheese - 500g' }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'not for sale' && e.shop === 'hyperone'), true)
})

test('comparison: only a page-confirmed price is compared', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 99.95, status: 'PARTIALLY VERIFIED' }),
    row({ shop: 'metro', price: 104.95, product: 'Juhayna Lactose Free Full Cream Milk 1L' }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'not verified' && e.detail === 'PARTIALLY VERIFIED'), true)
})

test('comparison: one shop is not a comparison, and says so', () => {
  const { comparisons, excluded } = buildComparisons([row({ shop: 'noon', seller: 'noon', price: 99.7 })])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded[0].reason, 'only one shop')
})

test('comparison: a marketplace seller goes for who is selling, and the reason names him', () => {
  // Persil at Noon, 2,417.94, sold by Dataflow Creative. The row leaves the comparison because
  // of WHO is selling it, not because 2,417.94 is a big number, and the reason says so with the
  // seller's name in it. A size filter would have got this right tonight and a clearance wrong.
  const product = 'Persil Deep Clean Automatic Powder Detergent - 8 kg'
  const { comparisons, excluded } = buildComparisons([
    row({
      shop: 'noon',
      product,
      seller: 'Dataflow Creative',
      price: 2417.94,
      outlier: { kind: 'third-party-seller', why: 'sold by Dataflow Creative, not by the shop, at 5.4x the usual price' },
    }),
    row({ shop: 'metro', product, price: 444.99 }),
  ])
  const gone = excluded.find((e) => e.reason === 'third-party-seller')
  assert.equal(gone?.shop, 'noon')
  assert.match(String(gone?.detail), /Dataflow Creative/)
  assert.equal(comparisons.length, 0)
})

test('comparison: a marketplace seller at a small premium still goes', () => {
  // 1.1x, not 5x. The price is not the shop's and the shopper would still be buying from a
  // stranger, so the row goes for the same reason at any size.
  const product = 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV'
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'noon', product, seller: 'Super M', price: 17684 }),
    row({ shop: 'hyperone', product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H', price: 15699 }),
  ])
  assert.equal(comparisons.length, 0)
  const gone = excluded.find((e) => e.reason === 'third-party-seller')
  assert.match(String(gone?.detail), /Super M/)
})

test("comparison: the shop's own extraordinary price stays, with a note", () => {
  // Same product, same 8 kg pack, and the shop itself is asking 2,417.94. Real money, so it is
  // compared and the note says it is extraordinary. Hiding it would hide a price.
  const product = 'Persil Washing Powder for Automatic Washing Machines - 8 kg'
  const { comparisons, excluded } = buildComparisons([
    row({
      shop: 'noon',
      product,
      seller: 'noon',
      price: 2417.94,
      extraordinary: "about 4.6x the usual price for this product, and it is the shop's own price, so it is real",
    }),
    row({ shop: 'metro', product, price: 523.45 }),
  ])
  assert.equal(excluded.length, 0)
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].priciest.price, 2417.94)
  assert.match(String(comparisons[0].note), /about 4\.6x the usual price/)
})

test("comparison: a caveat on the price travels into the row's own note", () => {
  // The iPhone: Dream2000's 69,990 has a struck-through 84,000 beside it, so it is a markdown
  // from that shop's own list and not the list price. A reader who is told only "61.3% dearer"
  // reads it as the going rate, so the fact rides on the comparison row itself.
  const product = 'Apple iPhone 16 ,128 GB ,8 GB ,5G ,Single SIM - Ultramarine'
  const { comparisons } = buildComparisons(
    [
      row({ shop: 'btech', product, price: 43399, seller: 'UPGRADE', sellerRead: true }),
    row({
      shop: 'dream2000',
      product,
      price: 69990,
      caveat: "LE 69,990 with a struck-through LE 84,000 beside it, so it is a markdown of 16.7% from that shop's own list",
      }),
    ],
    // The electronics half compares offers, so a marketplace seller's price stays in.
    { includeMarketplaceSellers: true },
  )
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].priciest.shop, 'dream2000')
  assert.match(String(comparisons[0].note), /struck-through LE 84,000/)
  assert.match(String(comparisons[0].note), /dream2000:/)
})

test('comparison: one shop listing the product twice takes one place, at its lower price', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', seller: 'noon', price: 17684, product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'noon', seller: 'noon', price: 18999, product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].shopCount, 2)
  assert.equal(comparisons[0].priciest.price, 17684)
})

test('comparison: a clean pair carries no note', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({ shop: 'noon', seller: 'noon', price: 17684, product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
  ])
  assert.equal(comparisons[0].note, null)
})

test('comparison: the same model written with a regional suffix says so', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', seller: 'noon', price: 21650, product: '55-inch Crystal UHD Smart TV U8000H UA55U8000HUXEG black' }),
    row({ shop: 'hyperone', price: 22699, product: 'Samsung Mini LED TV - 55 Inch - UA55U8000HGXXP' }),
  ])
  assert.match(String(comparisons[0].note), /differ only in their suffix/)
})

test('comparison: a dearer price more than double the cheapest is not quoted as a saving', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'amazon', seller: 'Amazon.eg', price: 779.98, product: 'Persil Washing Powder for Automatic Washing Machines - 8 kg' }),
    row({ shop: 'noon', seller: 'noon', price: 2417.94, product: 'Persil Washing Powder for Automatic Washing Machines - 8 kg' }),
  ])
  assert.match(String(comparisons[0].note), /more than double/)
})

test('comparison: the seller travels with the number wherever a row is shown', () => {
  // noon Grocery is noon's own grocery arm, so its price is the shop's price and it compares.
  // The seller is still carried beside the number: a reader should never have to guess who it is.
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', price: 211.1, seller: 'noon Grocery', product: 'Crystal Sunflower Oil - 1.6L' }),
    row({ shop: 'spinneys', price: 196.95, product: 'Crystal Sunflower Oil - 1.6L' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'spinneys')
  assert.equal(comparisons[0].priciest.shop, 'noon')
  assert.equal(comparisons[0].priciest.seller, 'noon Grocery')
})

test('comparison: the shop selling its own stock on its own marketplace is the shop', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'noon', price: 17684, seller: 'noon', product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'hyperone')
})

test('comparison: a marketplace price with no seller read is not compared', () => {
  const { excluded } = buildComparisons([
    row({ shop: 'amazon', price: 190, seller: null, product: 'Downy fabric softener with valley dew scent - 1 L' }),
    row({ shop: 'spinneys', price: 99.95, seller: null, product: 'Downy Fabric Softener Valley Dew, 1 L' }),
  ])
  assert.equal(excluded.some((e) => e.reason === 'seller unread' && e.shop === 'amazon'), true)
})

test('comparison: a first-party shop needs no seller line', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'spinneys', price: 99.95, seller: null, product: 'Downy Fabric Softener Valley Dew, 1 L' }),
    row({ shop: 'hyperone', price: 99.96, seller: null, product: 'Downy Valley Dew Fabric Softener - 1L' }),
  ])
  assert.equal(comparisons.length, 1)
})

test('comparison: a marketplace seller never stands in for a shop', () => {
  // The television row is a stranger's asking price on Noon, so it leaves; the softener is two
  // shops and stays. One run, both sides of the line.
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'noon', price: 17684, seller: 'Super M', product: 'Samsung 43 Inch Crystal UHD U8000H 4K Smart TV' }),
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({ shop: 'spinneys', price: 99.95, product: 'Downy Fabric Softener Valley Dew, 1 L' }),
    row({ shop: 'metro', price: 112.95, product: 'Downy Fabric Softener Valley Dew -1l' }),
  ])
  assert.equal(comparisons.find((c) => /samsung/i.test(c.product)), undefined)
  assert.equal(excluded.some((e) => e.reason === 'third-party-seller' && /Super M/.test(e.detail)), true)
  const softener = comparisons.find((c) => /downy/i.test(c.product))
  assert.equal(softener?.kind, 'shop vs shop')
})

test('comparison: a price from the shop own API compares, and says so', () => {
  // Seoudi's storefront gates product pages behind a delivery area, so its price comes
  // from its own GraphQL. That is still Seoudi's price for the same pack: it compares,
  // and the row carries fromApi so nobody reads it as a page read.
  const { comparisons } = buildComparisons([
    row({ shop: 'kheirzaman', price: 155.75, product: 'Crystal Sunflower Oil - 1.6l', status: 'VERIFIED' }),
    row({ shop: 'seoudi', price: 195.75, product: 'Crystal Sunflower Oil - 1.6 Liter', status: 'API ONLY' }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'kheirzaman')
  assert.equal(comparisons[0].cheapest.fromApi, false)
  assert.equal(comparisons[0].priciest.shop, 'seoudi')
  assert.equal(comparisons[0].priciest.fromApi, true)
  assert.equal(comparisons[0].difference, 40)
})

test('comparison: a partially verified price still compares with nothing', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'kheirzaman', price: 155.75, product: 'Crystal Sunflower Oil - 1.6l' }),
    row({ shop: 'seoudi', price: 195.75, product: 'Crystal Sunflower Oil - 1.6 Liter', status: 'PARTIALLY VERIFIED' }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'not verified' && e.detail === 'PARTIALLY VERIFIED'), true)
})

test('comparison: two pack sizes of one grocery product never compare', () => {
  // Ariel Lavender powder at 8 kg and at 4.5 kg is not a saving, it is a smaller box.
  const { comparisons } = buildComparisons([
    row({ shop: 'spinneys', price: 479.95, product: 'Ariel Automatic Laundry Powder Lavender, 8 kg' }),
    row({ shop: 'seoudi', price: 364.95, product: 'Ariel Automatic Powder Detergent, Lavender - 4.5 kg', status: 'API ONLY' }),
  ])
  assert.equal(comparisons.length, 0)
})

test('comparison: a pack of two is not the single pack', () => {
  const { comparisons } = buildComparisons([
    row({ shop: 'carrefour', price: 479.99, product: 'Ariel Automatic Laundry Powder Detergent with Lavender Scent - 8 Kg' }),
    row({ shop: 'noon', price: 412.95, product: 'Ariel Automatic Powder Detergent - 4.5 kg + 350 ml, Pack of 2', status: 'API ONLY' }),
  ])
  assert.equal(comparisons.length, 0)
})

test('comparison: noon Grocery on noon is the shop, not a marketplace seller', () => {
  // The shop's own grocery arm is noon. Marking it as a third-party seller would tell a
  // reader that Noon's price is somebody else's asking price.
  const { comparisons } = buildComparisons([
    row({ shop: 'kheirzaman', price: 155.75, product: 'Crystal Sunflower Oil - 1.6l' }),
    row({
      shop: 'noon',
      price: 211.1,
      product: 'Crystal Sunflower Oil 1.6Liters',
      seller: 'noon Grocery',
    }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].kind, 'shop vs shop')
})

test('comparison: a third-party row leaves even when the flag was never set on it', () => {
  // The rule is read off the seller line, so a ledger row that reached here without an outlier
  // verdict still cannot pass as the shop's price.
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 15699, product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H' }),
    row({
      shop: 'noon',
      price: 17684,
      product: 'Samsung LED TV - 43 Inch - Crystal UHD - 43U8000H',
      seller: 'Super M',
    }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.filter((e) => e.reason === 'third-party-seller').length, 1)
})

test('comparison: a marketplace listing next to two shops leaves the two shops comparing', () => {
  // Persil 8 kg: Carrefour 444.99, Metro 489.95, and Noon at 2,417.94 sold by Dataflow Creative.
  // The stranger's row goes with his name recorded; the two shops still compare each other.
  const product = 'Persil Deep Clean Automatic Powder Detergent - 8 kg'
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'carrefour', price: 444.99, product, seller: 'Carrefour', sellerRead: true }),
    row({ shop: 'metro', price: 489.95, product }),
    row({
      shop: 'noon',
      price: 2417.94,
      product,
      seller: 'Dataflow Creative',
      outlier: { kind: 'third-party-seller', why: 'sold by Dataflow Creative, not by the shop, at 5.4x the usual price', shopper: '' },
    }),
  ])
  assert.equal(comparisons.length, 1)
  assert.equal(comparisons[0].cheapest.shop, 'carrefour')
  assert.equal(comparisons[0].priciest.shop, 'metro')
  assert.equal(comparisons[0].shopCount, 2)
  assert.equal(excluded.some((e) => e.reason === 'third-party-seller' && /Dataflow Creative/.test(e.detail)), true)
})

test('comparison: a different pack is still taken out of the table', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'carrefour', price: 444.99, product: 'Persil Deep Clean Automatic Powder Detergent - 8 kg' }),
    row({
      shop: 'metro',
      price: 199.95,
      product: 'Persil Deep Clean Automatic Powder Detergent - 8 kg',
      outlier: { kind: 'different-pack', why: 'one price for 6 units, not for the single item', shopper: '' },
    }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'different pack'), true)
})

test('comparison: Raya is a marketplace, and its own stock is Raya Shop', () => {
  // A Philips iron on Raya was sold by Jumpo Electronics, and the same television carries offers
  // from Radio Talaat and Modern home electric beside Raya Shop's own.
  const product = 'Philips EasySpeed Steam Iron, 2000 Watt, Red - GC1742/46'
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'raya', product, price: 1798, seller: 'Jumpo Electronics' }),
    row({ shop: 'btech', product, price: 1679, seller: 'B.TECH', sellerRead: true }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'third-party-seller' && /Jumpo/.test(e.detail)), true)

  const own = buildComparisons([
    row({ shop: 'raya', product, price: 22499, seller: 'Raya Shop' }),
    row({ shop: 'hyperone', product, price: 22699, seller: null }),
  ])
  assert.equal(own.comparisons.length, 1)
  assert.equal(own.comparisons[0].cheapest.shop, 'raya')
})

test('comparison: an unread field is never the same value as a field the page left empty', () => {
  // The rule that came out of the seller bug, applied to every optional field: a null that means
  // "nobody looked" must be distinguishable from a null that means "the page said nothing",
  // because a rule may only treat the second as a pass.
  assert.equal(fieldState(84000, true), 'read')
  assert.equal(fieldState(null, true), 'silent')
  assert.equal(fieldState(null, false), 'unread')
  assert.equal(fieldState(null, undefined), 'unread')
  assert.notEqual(fieldState(null, undefined), fieldState(null, true))
})

test('comparison: who is selling has three answers, and unread is not the shop', () => {
  // The defect this closes: a row with no seller string printed as "the shop itself" on shops
  // nobody had read for a seller line. A null is only the shop when the shop's pages carry no
  // seller line at all, and that is a fact with a page and a date behind it.
  assert.equal(sellerOwnership({ shop: 'hyperone', seller: null }), 'shop') // its pages carry no seller line, read 07/12 20:48
  assert.equal(sellerOwnership({ shop: 'btech', seller: null }), 'unread') // its buy box names a seller; nobody read it
  assert.equal(sellerOwnership({ shop: 'a-shop-nobody-read', seller: null }), 'unread')
  assert.equal(sellerOwnership({ shop: 'noon', seller: 'Super M' }), 'marketplace')
  assert.equal(sellerOwnership({ shop: 'noon', seller: 'noon Grocery' }), 'shop')
  assert.equal(sellerOwnership({ shop: 'btech', seller: 'B.TECH', sellerRead: true }), 'shop')
})

test('comparison: a null seller on a shop nobody has read is a gap, not a shop comparison', () => {
  // Before the page-shape record, this row passed as the shop's own price: the sets of shops that
  // publish a seller line were a guess about the shops we already knew, and a shop outside them
  // got the convenient reading for free.
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 100 }),
    row({ shop: 'a-shop-nobody-read', price: 120 }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'seller unknown' && e.shop === 'a-shop-nobody-read'), true)
})

test('comparison: a shop whose pages name a seller, with no seller read, is a gap', () => {
  const { comparisons, excluded } = buildComparisons([
    row({ shop: 'hyperone', price: 100 }),
    row({ shop: 'btech', price: 120, seller: null }),
  ])
  assert.equal(comparisons.length, 0)
  assert.equal(excluded.some((e) => e.reason === 'seller unread' && e.shop === 'btech'), true)
})

test('comparison: a side says who is selling, so no printer has to guess', () => {
  const { comparisons } = buildComparisons(
    [row({ shop: 'hyperone', price: 100 }), row({ shop: 'noon', price: 120, seller: 'Super M' })],
    { includeMarketplaceSellers: true },
  )
  assert.equal(comparisons[0].cheapest.sellerOwner, 'shop')
  assert.equal(comparisons[0].priciest.sellerOwner, 'marketplace')
  assert.equal(comparisons[0].kind, 'shop vs marketplace seller')
})

test('a seller name written in Arabic keeps its letters', () => {
  // Stripping everything outside a-z0-9 reduced two different Arabic shop names to the empty
  // string, and they then matched each other: a name check that cannot tell two names apart is
  // not a check. elbadr's own name is Arabic and Latin together.
  assert.equal(sellerNameKey('البدر جروب - ELBADR GROUP STORES'), 'البدرجروبelbadrgroupstores')
  assert.notEqual(sellerNameKey('البدر جروب'), sellerNameKey('بدر الدين'))
  assert.equal(isOwnStock('elbadr', 'البدر جروب - ELBADR GROUP STORES'), true)
})
