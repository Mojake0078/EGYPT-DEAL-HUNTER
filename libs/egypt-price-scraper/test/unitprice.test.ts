import { test } from 'node:test'
import assert from 'node:assert/strict'
import { displayUnitPrice, familyOf, normaliseSize, rankByUnit, sizeFromTitle, unitPrice } from '../src/unitprice.js'

test('unit price: the Ariel case, 4.5kg looks cheaper and costs 26% more per kilo', () => {
  const small = unitPrice(339.95, normaliseSize('4.5kg'))
  const large = unitPrice(479, normaliseSize('8kg'))
  assert.equal(small?.value, 75.54)
  assert.equal(large?.value, 59.88)
  assert.ok(small!.value > large!.value)
  assert.ok(Math.abs(small!.value / large!.value - 1.261) < 0.001)
})

test('unit price: grams and millilitres become kilos and litres', () => {
  assert.equal(normaliseSize('400 g')?.quantity, 0.4)
  assert.equal(normaliseSize('400 ml')?.quantity, 0.4)
  assert.equal(normaliseSize('400Ml')?.unit, 'l')
  assert.equal(unitPrice(99.95, normaliseSize('1 L'))?.value, 99.95)
  assert.equal(unitPrice(248, normaliseSize('400ml'))?.value, 620)
})

test('unit price: a pack of six is six times the size, so the unit price divides by six', () => {
  const six = normaliseSize('1L', 6)
  assert.equal(six?.quantity, 6)
  assert.equal(unitPrice(535, six)?.value, 89.17)
})

test('unit price: a size we cannot read is null, never the pack price', () => {
  assert.equal(normaliseSize('large'), null)
  assert.equal(normaliseSize(''), null)
  assert.equal(normaliseSize(null), null)
  assert.equal(unitPrice(479, null), null)
})

test('unit price: the raw words are always kept beside the number', () => {
  const s = normaliseSize('8 KG')
  assert.equal(s?.raw, '8 KG')
  assert.equal(s?.quantity, 8)
  assert.equal(sizeFromTitle('Ariel Automatic Powder Lavender 8Kg')?.toLowerCase(), '8kg')
  assert.equal(sizeFromTitle('Juhayna Full Cream Milk - 1L (Pack of 6)'), '6 x 1L')
})

test('unit price: ranked and unsized rows are returned separately, never in one order', () => {
  const rows = [
    { shop: 'metro', price: 339.95, unitPrice: unitPrice(339.95, normaliseSize('4.5kg')) },
    { shop: 'amazon', price: 479, unitPrice: unitPrice(479, normaliseSize('8kg')) },
    { shop: 'btech', price: 16999, unitPrice: null },
  ]
  const { ranked, unsized } = rankByUnit(rows)
  assert.deepEqual(
    ranked.map((r) => r.shop),
    ['amazon', 'metro'],
  )
  assert.deepEqual(
    unsized.map((r) => r.shop),
    ['btech'],
  )
})

test('unit price: the ways Egyptian shops write a size, including the ones that broke the first pass', () => {
  assert.equal(sizeFromTitle('Ariel Lavender Automatic Laundry Detergent - 8K'), '8K')
  assert.equal(normaliseSize('8K')?.quantity, 8)
  assert.equal(sizeFromTitle('Downy fabric softener - 1 L (Pack of 1)'), '1 L')
  assert.equal(normaliseSize(sizeFromTitle('Downy fabric softener - 1 L (Pack of 1)'))?.quantity, 1)
  assert.equal(normaliseSize('6 x 1L')?.quantity, 6)
  assert.equal(unitPrice(535, normaliseSize('6 x 1L'))?.value, 89.17)
})

test('family: pack sizes of one product are one family, variants are not', () => {
  assert.equal(familyOf('Ariel Automatic Powder Lavender 4.5Kg'), familyOf('Ariel Automatic Laundry Powder Lavender, 8 kg'))
  // Known limit, kept as a test so it cannot regress silently: one shop spells it
  // Bukhoor and another BUKHOUR2, so the family splits instead of merging.
  assert.notEqual(familyOf('Ariel Automatic Detergent Powder Bukhoor 4.5 KG'), familyOf('ARIEL - WASHING POWDER AUTOMATIC BUKHOUR2 - 4.5KG'))
  assert.notEqual(familyOf('Ariel Automatic Powder Lavender 4.5Kg'), familyOf('Ariel Automatic Detergent Powder Bukhoor 8 KG'))
  assert.equal(familyOf('Persil Washing Powder for Automatic Washing Machines - 8 kg'), familyOf('Persil Automatic Powder Detergent 8KG Mainstream (28 Washloads)'))
  assert.equal(familyOf('Juhayna Full Cream Milk - 1L (Pack of 6)'), familyOf('Juhayna Full Cream Milk - 1L'))
  assert.notEqual(familyOf('Juhayna Full Cream Milk - 1L'), familyOf('Juhayna Lactose Free Full Cream Milk - 1L'))
})

test('unit price: Arabic numerals and Arabic unit words, as Egyptian shops publish them', () => {
  assert.equal(normaliseSize('٨ كجم')?.quantity, 8)
  assert.equal(normaliseSize('١.٥ لتر')?.quantity, 1.5)
  assert.equal(unitPrice(479.95, normaliseSize('٨ كجم'))?.value, 59.99)
})

test('display unit: a 50ml roll-on is priced per 100ml, not per litre', () => {
  const size = normaliseSize('50ml')
  assert.equal(unitPrice(88.95, size)?.value, 1779)
  assert.equal(displayUnitPrice(88.95, size)?.value, 177.9)
  assert.equal(displayUnitPrice(88.95, size)?.label, '177.9 EGP per 100ml')
  assert.equal(displayUnitPrice(309.95, normaliseSize('400Ml'))?.value, 77.49)
  assert.equal(displayUnitPrice(40.99, normaliseSize('1 kg'))?.value, 40.99)
  assert.equal(displayUnitPrice(30, normaliseSize('50 g'))?.value, 60)
  assert.equal(displayUnitPrice(479.95, normaliseSize('8 kg'))?.label, '59.99 EGP per kg')
})

test('unit price: the Arabic decimal separator ٫ is a decimal point, not a full stop', () => {
  assert.equal(normaliseSize('١٫٥ لتر')?.quantity, 1.5)
  assert.equal(displayUnitPrice(30, normaliseSize('٥٠ جم'))?.label, '60 EGP per 100g')
})
