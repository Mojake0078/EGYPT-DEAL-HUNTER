/**
 * Is this offer the product the user asked for, or a near match?
 *
 * A watch on "Ariel 8kg" must not headline a 3.6L gel that says "equivalent to
 * 8kg powder", a bundle, or a refill. Near matches are still worth showing, but
 * kept apart from the answer.
 */
const NEAR = /\b(equivalent to|equals? to|bundle|combo|pack of \d|multipack|refill|replacement)\b/i
const STOP = new Set(['the', 'a', 'an', 'and', 'with', 'for', 'of', 'in'])

/** The product forms a title can name: a gel is not the powder it claims to equal. */
const FORMS: [RegExp, RegExp][] = [
  [/powder|مسحوق/, /gel|liquid|سائل|capsules?|pods?|tablets?/],
  [/gel|liquid|سائل/, /powder|مسحوق/],
]

/** Arabic words as the shops write them in English titles, so "مسحوق غسيل 8 كجم" can match a powder. */
const AR: Record<string, string> = {
  اريال: 'ariel',
  برسيل: 'persil',
  مسحوق: 'powder',
  غسيل: 'detergent',
  بودره: 'powder',
  سائل: 'liquid',
  اوتوماتيك: 'automatic',
  كجم: 'kg',
  كيلو: 'kg',
  كيلوجرام: 'kg',
}
const fold = (w: string) =>
  w
    .replace(/[\u0610-\u061A\u064B-\u065F\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (/[\u0600-\u06FF]/.test(w) ? (AR[fold(w)] ?? fold(w)) : w))

export function isExactMatch(title: string, query: string): boolean {
  if (NEAR.test(title)) return false
  const asked = words(query).filter((w) => !STOP.has(w))
  if (!asked.length) return true
  const have = words(title)
  const set = new Set(have)
  const joined = have.join('')
  if (!asked.every((w) => set.has(w) || (w.length >= 3 && joined.includes(w)))) return false
  for (const [askedForm, otherForm] of FORMS) {
    if (askedForm.test(query) && otherForm.test(title) && !askedForm.test(title)) return false
  }
  return true
}
