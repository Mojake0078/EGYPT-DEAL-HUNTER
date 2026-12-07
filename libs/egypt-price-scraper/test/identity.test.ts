import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productIdentity, sameProduct, groupByProduct, sizesOf } from '../src/identity.js'

const same = (a: string, b: string) => sameProduct(productIdentity(a), productIdentity(b))

test('identity: the same Samsung 55" model at three shops is one product', () => {
  const noon =
    '55-inch Crystal UHD Smart TV U8000H with 4K resolution and Vision AI (2026) UA55U8000HUXEG black'
  const raya = 'Samsung U8000H 55 Inch 4K UHD Smart LED TV with Built In Receiver - UA55U8000H'
  const hyperone = 'Samsung Mini LED TV - 55 Inch - Crystal UHD 4K - Vision AI Smart - 2026 - UA55U8000HGXXP'
  assert.ok(same(raya, hyperone))
  assert.ok(same(noon, raya), 'a title with no brand still names the model')
})

test('identity: a different 55" Samsung is a different product', () => {
  const u8000h = 'Samsung U8000H 55 Inch 4K UHD Smart LED TV with Built In Receiver - UA55U8000H'
  const m70h =
    'Samsung 55-inch Mini LED 4K Smart TV, Advanced AI Picture Engine, HDR10+, Smart Tizen OS, UA55M70HAUXEG (2026 Model)'
  const qled = 'Samsung TV 55 inch QLED 4K Framless Built In Receiver Q55Q6F - Black / 55"'
  assert.equal(same(u8000h, m70h), false)
  assert.equal(same(u8000h, qled), false)
})

test('identity: a 43" and a 55" of one family are not the same television', () => {
  const a = 'Samsung LED TV - 43 Inch - Crystal UHD - Vision AI Smart - 2026 - 43U8000H'
  const b = 'Samsung U8000H 55 Inch 4K UHD Smart LED TV with Built In Receiver - UA55U8000H'
  assert.equal(same(a, b), false)
})

test('identity: a television sold with a wall mount is the same television', () => {
  const bare = 'SAMSUNG 43 Inch FHD Smart LED TV with Built In Receiver - UA43F6000F'
  const gift = 'Samsung 43" Full HD Smart TV 43F6000F + ROCK TV Wall Mount (26-63 Inch) (GIFT) - Black / 43"'
  assert.ok(same(bare, gift))
  assert.ok(sizesOf(gift).includes('43inch'))
})

test('identity: an FHD and a UHD of the same size and brand are different products', () => {
  const fhd = 'SAMSUNG 43 Inch FHD Smart LED TV with Built In Receiver - UA43F6000F'
  const uhd = 'Samsung LED TV - 43 Inch - Crystal UHD - Vision AI Smart - 2026 - 43U8000H'
  assert.equal(same(fhd, uhd), false)
})

test('identity: the same shampoo at five shops is one product, scents are not', () => {
  const titles = [
    'Downy Fabric Softener Valley Dew, 1 L',
    'Downy Valley Dew Fabric Softener - 1L',
    'Downy Fabric Softener Valley Dew -1l',
    'Downy fabric softener with valley dew scent - 1 L (Pack of 1)',
    'Downy Fabric Softener Valley Dew - 1L',
  ]
  const groups = groupByProduct(titles.map((t) => ({ title: t })))
  assert.equal(groups.length, 1, 'five listings, one product')
  const ariel = [
    'Ariel Automatic Powder Lavender 8Kg',
    'Ariel Automatic Laundry Powder Lavender, 8 kg',
    'Ariel Lavender Automatic Laundry Detergent - 8K',
  ]
  assert.equal(groupByProduct(ariel.map((t) => ({ title: t }))).length, 1, 'Lavender 8 kg written three ways')
  assert.equal(
    same(ariel[0], 'Ariel Automatic Detergent Powder Bukhoor 8 KG'),
    false,
    'Bukhoor is another scent',
  )
  assert.equal(
    same(ariel[0], 'Ariel Automatic Laundry Detergent Powder with Touch of Downy Freshness - 8kg'),
    false,
  )
})

test('identity: a different power rating is a different power bank', () => {
  const zolo = 'Anker Zolo Power Bank 20000mAh 45W Max, 2 Integrated USB-C Cables (Blue)'
  const thirty = 'Anker A1384H11 Power Bank 20000mAh 30W - Black / 20000mAh / 30W'
  assert.equal(same(zolo, thirty), false)
  assert.ok(same(thirty, 'Anker A1384H11 Power Bank USB + 2x Type-C 30W Fast Charging 20000mAh - Black'))
})

test('identity: a Plus variety is not the plain one, and a different roll-on is not the same deodorant', () => {
  assert.equal(same('Domty Plus Istanbolly Cheese - 500g', 'Domty Istanbolly Cheese - 500g'), false)
  assert.equal(
    same(
      'Nivea Black Pearl & Beauty Anti-Perspirant Woman Deodorant Roll On 50ml',
      'Nivea Roll On Men Fresh Active 50Ml',
    ),
    false,
  )
})

test('identity: a colour is not a different product', () => {
  assert.ok(
    same(
      'Logitech G102 Wired Gaming Mouse , White',
      'Logitech G102 Light Sync Gaming Mouse with Customizable RGB Lighting, 8000 DPI',
    ),
  )
  assert.ok(
    same('Jbl Go 4 Portable Bluetooth Speaker , Squad', 'JBL Go 4 Waterproof Portable Bluetooth Speaker'),
  )
})

test('identity: a title that names no brand and no model has no identity, so it compares with nothing', () => {
  const id = productIdentity('Intensive Care Aloe Soothe Body Lotion 400ml')
  assert.equal(id.confident, false)
  assert.equal(id.key, null)
})

test('identity: a misspelt variant word does not split the same product', () => {
  // Carrefour writes "Lavendar", Spinneys writes "Lavender": one 8 kg pack, not two products.
  const a = productIdentity('Ariel Automatic Laundry Powder Detergent with Lavendar Scent - 8 Kg')
  const b = productIdentity('Ariel Automatic Laundry Powder Lavender, 8 kg')
  assert.equal(a.variants.join('+'), 'lavender')
  assert.equal(sameProduct(a, b), true)
})

test('identity: Fairy names a brand, so its listing is identified', () => {
  const id = productIdentity('Fairy Liquid Dishwashing - 2 Liter - Lemon Scent')
  assert.equal(id.brand, 'fairy')
  assert.equal(id.confident, true)
})

test('identity: the key does not contain the shop spelling', () => {
  // The key is brand, size and variant, normalised; the raw name is display only.
  const a = productIdentity('Ariel Automatic Laundry Powder Detergent with Lavendar Scent - 8 Kg')
  const b = productIdentity('Ariel Automatic Laundry Powder Lavender, 8 kg')
  assert.equal(a.key, b.key)
  assert.equal(String(a.key).includes('lavendar'), false)
})

test('identity: the same oil in three spellings is one product, not three', () => {
  const a = productIdentity('Crystal Sunflower Oil - 1.6 Liter')
  const b = productIdentity('Crystal Sunflower Oil - 1.6l')
  const c = productIdentity('Crystal Sunflower Oil 1.6 L')
  assert.equal(a.kind, 'sunflower oil')
  assert.equal(a.confident, true)
  assert.equal(sameProduct(a, b), true)
  assert.equal(sameProduct(a, c), true)
})

test('identity: a brand sunflower oil is not its corn oil', () => {
  const sunflower = productIdentity('Crystal Sunflower Oil - 1.6l')
  const corn = productIdentity('Crystal Corn Oil - 1.6l')
  assert.equal(corn.kind, 'corn oil')
  assert.equal(sameProduct(sunflower, corn), false)
  assert.notEqual(sunflower.key, corn.key)
})

test('identity: a 1 litre bottle is not a 1.6 litre bottle', () => {
  const small = productIdentity('Crystal Sunflower Oil - 1L')
  const large = productIdentity('Crystal Sunflower Oil - 1.6l')
  assert.equal(sameProduct(small, large), false)
})

test('identity: Fairy dishwashing liquid matches across two shops wording', () => {
  const a = productIdentity('Fairy Liquid Dishwashing - 2 Liter - Lemon Scent')
  const b = productIdentity('Fairy Concentrated Dishwashing Liquid with Lemon Scent - 2 L')
  assert.equal(a.kind, 'dishwashing liquid')
  assert.equal(sameProduct(a, b), true)
})

test('identity: Fairy dishwashing liquid is not Fairy dishwasher tablets', () => {
  const liquid = productIdentity('Fairy Liquid Dishwashing - 2 Liter - Lemon Scent')
  const tablets = productIdentity('Fairy Dishwasher Tablets - 80 Pieces')
  assert.equal(tablets.kind, 'dishwasher tablets')
  assert.equal(sameProduct(liquid, tablets), false)
})

test('identity: a catalogue digit on a scent word is not a model code', () => {
  // Spinneys sells "ARIEL - WASHING POWDER AUTOMATIC BUKHOUR2 - 4.5KG"; Carrefour writes
  // "Ariel Automatic Laundry Powder Detergent with Bukhour Scent - 4.5 kgs". The "2" is
  // Spinneys' catalogue code, and reading it as a model split one 4.5 kg pack in two.
  const a = productIdentity('ARIEL - WASHING POWDER AUTOMATIC BUKHOUR2 - 4.5KG')
  const b = productIdentity('Ariel Automatic Laundry Powder Detergent with Bukhour Scent - 4.5 kgs')
  assert.equal(a.models.length, 0)
  assert.equal(a.variants.join('+'), 'bukhoor')
  assert.equal(sameProduct(a, b), true)
})

test('identity: bukhoor is not lavender', () => {
  const a = productIdentity('Ariel Automatic Laundry Powder Detergent with Bukhour Scent - 4.5 kgs')
  const b = productIdentity('Ariel Automatic Powder Detergent - Lavender Scent - 4.5 Kg')
  assert.equal(sameProduct(a, b), false)
})

test('identity: a catalogue digit on a noise word is not a model either', () => {
  // The rule, once: letters that the key already knows plus a digit are that word, not a
  // model code. "Powder3" and "POWDER" are the same word to the key.
  const a = productIdentity('Persil Low Suds Powder - 5Kg')
  const b = productIdentity('Persil Low Suds Powder3 - 5Kg')
  assert.equal(a.models.length, 0)
  assert.equal(b.models.length, 0)
  assert.equal(sameProduct(a, b), true)
})

test('identity: "with touch of downy" is the same variant as "downy"', () => {
  // Carrefour writes the phrase, Metro writes the word. One product, two shops.
  assert.equal(
    sameProduct(
      productIdentity('Ariel Automatic Laundry Powder Detergent with Touch of Downy - 8 Kg'),
      productIdentity('Ariel Automatic Powder Downy8Kg'),
    ),
    true,
  )
})

test('identity: "antiperspirant roll on" is the same stick as "roll on"', () => {
  assert.equal(
    sameProduct(
      productIdentity('Nivea Men Antiperspirant Roll on for Men - Fresh Active Scent - 50 ml'),
      productIdentity('Nivea Roll On Men Fresh Active 50Ml'),
    ),
    true,
  )
})

test("identity: a shop's own-language name in brackets is not a variant", () => {
  // Kheir Zaman's catalogue names the product in Arabic. Written beside the English title, every
  // Arabic word became a fingerprint token and the row sat alone while the same oil at Carrefour
  // sat alone beside it. The bracket is a translation, and a translation is not a variant.
  const withBracket = productIdentity('Crystal Sunflower Oil - 5 Liter (كريستال زيت عباد الشمس 5 لتر)')
  const plain = productIdentity('Crystal Sunflower Oil - 5 Liter')
  assert.equal(withBracket.key, plain.key)
  assert.equal(sameProduct(withBracket, plain), true)
})

test('identity: no Arabic word ever reaches the key as a variant', () => {
  const id = productIdentity('Crystal Corn Oil - 3.5 Liter (كريستال زيت ذرة 3.5 لتر)')
  assert.doesNotMatch(String(id.key), /[\u0600-\u06FF]/)
  assert.deepEqual(id.variants, [])
})

test('identity: an Arabic-only title has no key, and says so instead of guessing', () => {
  // The parser reads Latin brand, size and kind words; an Arabic-only name has none of them, so
  // the row is not confident and cannot enter a comparison. That is the honest outcome, and it is
  // why the English title is the one that goes in the key and the shop's own name goes in the note.
  const id = productIdentity('كريستال زيت ذرة 1.6 لتر')
  assert.equal(id.key, null)
  assert.equal(id.confident, false)
})

test('identity: 5G is a network, not five grams', () => {
  // The size reader matches a number and a unit, and G is grams, so the iPhone's key carried
  // "5g" as a size and the same handset at two shops got two keys.
  const btech = productIdentity('Apple iPhone 16 ,128 GB ,8 GB ,5G ,Single SIM - Ultramarine')
  const dream = productIdentity('Apple iPhone 16 - 8GB / 128GB / Black')
  assert.deepEqual(btech.sizes, ['128gb', '8gb'])
  assert.equal(sameProduct(btech, dream), true)
})

test('identity: five grams of coffee is still five grams', () => {
  const id = productIdentity('Nescafe Gold Sachet 5 g')
  assert.deepEqual(id.sizes, ['5g'])
})

test('identity: "global version" is a market label, not a variant', () => {
  const global = productIdentity('Redmi Note 14 Pro 4G Ocean Blue 8GB RAM 256GB - Global Version')
  const plain = productIdentity('Xiaomi Redmi Note 14 Pro , 256 GB , 8 GB , 4G LTE , Dual-SIM - Ocean')
  assert.equal(sameProduct(global, plain), true)
})

test('identity: a single letter before the digits is a model, not the word "a"', () => {
  // The catalogue-code rule reads "A56" as the article "a" plus "56" and drops it, so every
  // Samsung A-series handset was unidentified and could not be compared at all on 7 Dec 2026.
  const a56 = productIdentity('Samsung Galaxy A56 , 256 GB , 8 GB , 5G , Dual-SIM - Awesome Olive')
  assert.deepEqual(a56.models, ['A56'])
  const a16 = productIdentity('Samsung Galaxy A16 128GB 4GB RAM Black')
  assert.deepEqual(a16.models, ['A16'])
})

test('identity: the colour a phone comes in is not a second product', () => {
  // B.TECH sells the A56 256 GB in Awesome Olive, Raya in Awesome Graphite. Same handset,
  // same storage, same RAM: the finish is a choice, not a different thing to compare.
  const olive = productIdentity('Samsung Galaxy A56 , 256 GB , 8 GB , 5G , Dual-SIM - Awesome Olive')
  const graphite = productIdentity('SAMSUNG Galaxy A56 Dual SIM, 256GB, 8GB RAM, 5G - Awesome Graphite')
  assert.equal(sameProduct(olive, graphite), true)
})

test('identity: olive oil is still a kind, not a colour', () => {
  const olive = productIdentity('Crystal Olive Oil 1 L')
  const sunflower = productIdentity('Crystal Sunflower Oil 1 L')
  assert.equal(olive.kind, 'olive oil')
  assert.equal(sameProduct(olive, sunflower), false)
})

test('identity: storage and RAM are both in GB, and a different storage is a different phone', () => {
  // Both titles carry 8 GB, which is the RAM, so an overlap check said "the sizes agree"
  // and put a 128 GB A56 against a 256 GB A56: a 9.7% saving that does not exist.
  const small = productIdentity('Samsung Galaxy A56 , 128 GB , 8 GB , 5G , Dual-SIM - Awesome Olive')
  const big = productIdentity('SAMSUNG Galaxy A56 Dual SIM, 256GB, 8GB RAM, 5G - Awesome Graphite')
  assert.equal(sameProduct(small, big), false)
})

test('identity: a television sold with a wall mount is still the same television', () => {
  const plain = productIdentity('Samsung 43 Inch Crystal UHD 43U8000H Smart TV')
  const withMount = productIdentity('Samsung 43 Inch Crystal UHD 43U8000H Smart TV with 26-63 Inch Wall Mount')
  assert.equal(sameProduct(plain, withMount), true)
})
