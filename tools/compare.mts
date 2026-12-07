/**
 * The short list: one product, the cheapest shop, the dearest shop, the difference.
 *
 * `build-ledger.mts` writes the evidence, one row per shop per product. This reads it and
 * answers the question a person actually asks. Everything it leaves out is printed with a
 * reason, because a comparison that is silently missing a shop reads as a complete one.
 *
 *   npx tsx tools/compare.mts                 # data/ledger.jsonl -> data/comparisons.jsonl
 *   npx tsx tools/compare.mts path/to/ledger.jsonl
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { buildComparisons, type LedgerRow } from '../libs/egypt-price-scraper/src/comparison.js'

const SRC = process.argv[2] ?? 'data/ledger.jsonl'
const OUT = process.argv[3] ?? 'data/comparisons.jsonl'
const MD = process.argv[4] ?? 'data/comparisons.md'

const rows = readFileSync(SRC, 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l) as LedgerRow)

const { comparisons, excluded } = buildComparisons(rows)
writeFileSync(OUT, comparisons.map((c) => JSON.stringify(c)).join('\n') + (comparisons.length ? '\n' : ''))

const money = (n: number) => n.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const SHOP: Record<string, string> = {
  noon: 'Noon',
  amazon: 'Amazon.eg',
  metro: 'Metro',
  spinneys: 'Spinneys',
  hyperone: 'HyperOne',
  btech: 'B.TECH',
  raya: 'Raya',
  dream2000: 'Dream2000',
  homzmart: 'Homzmart',
  elbadr: 'Elbadr',
  kimostore: 'Kimostore',
  carrefour: 'Carrefour',
  seoudi: 'Seoudi',
  kheirzaman: 'Kheir Zaman',
  twob: '2B',
}
const name = (s: string) => SHOP[s] ?? s

/** A price with the seller when the shop is not the seller. Never the shop's name alone. */
const side = (s: { shop: string; price: number; seller: string | null; fromApi: boolean }) =>
  `${name(s.shop)} ${money(s.price)}${s.fromApi ? '\u2020' : ''}${s.seller ? ` (بائع: ${s.seller})` : ''}`

/** The moment a price was true, as a person reads it. */
const when = (iso: string | null) => {
  if (!iso) return '؟'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '؟'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// A shop this run could not read at all is a blind spot, and a table that does not say so
// reads as complete coverage.
const unreachable = rows.filter((r) => (r as { unreachable?: string | null }).unreachable)
const blind = [...new Set(unreachable.map((r) => r.shop))].map((shop) => {
  const mine = unreachable.filter((r) => r.shop === shop)
  return { shop, rows: mine.length, why: (mine[0] as { unreachable?: string }).unreachable ?? '' }
})

/** The later of the two reads: the moment both prices in the row were true. */
const laterRead = (c: { cheapest: { readAt: string | null }; priciest: { readAt: string | null } }) =>
  [c.cheapest.readAt, c.priciest.readAt]
    .filter((x): x is string => !!x)
    .sort()
    .pop() ?? null

/**
 * What a shop's own catalogue does not carry, found by looking for it. A table that leaves a
 * shop out without saying why reads as if that shop were dearer or thinner than it is, and a
 * shop read and found empty is a different fact from a shop not read.
 */
const SHOP_GAPS: { shop: string; gap: string }[] = [
  {
    shop: 'metro',
    gap: 'بحثنا في كتالوجه أونلاين عن زيوت كريستال وفيري 2 لتر وكولجيت وجيهينة لاكتوز فري، ومفيش ولا واحد منهم عنده. اللي عنده اتقرأ، والباقي مش موجود أصلاً مش إنه غالي',
  },
]

const lines = [
  '| المنتج | الأرخص | الأغلى | الفرق | اتقرأ |',
  '|---|---|---|---|---|',
  ...comparisons.map(
    (c) =>
      `| ${c.product}${c.kind === 'shop vs shop' ? '' : ' \u2731'} | ${side(c.cheapest)} | ${side(c.priciest)} | ${money(c.difference)} (${c.differencePct}%) | ${when(laterRead(c))} |`,
  ),
]
const flagged = comparisons.filter((c) => c.note)
/**
 * Rows that left because of who is selling, not because of the number. Persil at Noon at 2,417.94
 * is the case: the reason is the seller, and a reason nobody can read is a row silently deleted.
 */
const thirdParty = excluded.filter((e) => e.reason === 'third-party-seller')
const sections = [
  '# مقارنة الأسعار',
  '',
  `${comparisons.length} منتج عند أكتر من محل، من ${rows.length} صف في الليدجر. الفرق = الأغلى ناقص الأرخص، والنسبة منه للأرخص.`,
  '',
  'كل سعر جنبه البائع لو المحل مش هو اللي بيبيع، وجنبه الوقت اللي اتقرأ فيه. السعر قياس بوقت، من غير وقته يبقى ذكرى.',
  '',
  lines.join('\n'),
  ...(comparisons.some((c) => c.cheapest.fromApi || c.priciest.fromApi)
    ? [
        '',
        '\u2020 السعر ده من API المحل نفسه، مش من صفحة المنتج. المحل هو اللي بيقوله ونفس العلبة، بس الطريقة أضعف من قراءة الصفحة، ومسجّلة كده في الليدجر.',
      ]
    : []),
  ...(thirdParty.length
    ? [
        '',
        '**صفوف خرجت من المقارنة لأن اللي بيبيعها مش المحل نفسه:**',
        ...thirdParty.map(
          (e) =>
            `- ${name(e.shop)} ${money(e.price)} — ${e.product.slice(0, 60)} — ${e.detail}. السعر مش سعر المحل، والصف في الليدجر بالبائع اللي عليه.`,
        ),
      ]
    : []),
  ...(flagged.length
    ? [
        '',
        '**مش محسوبة كتوفير قبل ما تتراجع:**',
        ...flagged.map((c) => `- ${c.product.slice(0, 60)} — ${c.note}`),
      ]
    : []),
  ...(SHOP_GAPS.length
    ? [
        '',
        '**محلات اتقرأت وكتالوجها مش فيه الحاجة:**',
        ...SHOP_GAPS.map((g) => `- ${name(g.shop)} — ${g.gap}.`),
      ]
    : []),
  ...(blind.length
    ? [
        '',
        '**مش في الجدول:**',
        ...blind.map(
          (b) =>
            `- ${name(b.shop)} — ${b.rows} صف، ${b.why}. السعر موجود في الليدجر، بس مش مقروء من الصفحة، فمش داخل المقارنة.`,
        ),
      ]
    : []),
  '',
]
writeFileSync(MD, sections.join('\n'))

/**
 * The electronics half, on its own page and to the same bar: every price read on the product page,
 * with the seller named where the shop hosts other sellers and the time it was read. Only rows where
 * two or more shops sell the same model with their own stock belong here; a row against a marketplace
 * seller is not a shop comparison.
 */
const ELECTRONICS = new Set([
  'btech',
  'raya',
  'dream2000',
  'elbadr',
  'kimostore',
  'homzmart',
  '2b',
  'elaraby',
])
const electronics = comparisons.filter((c) => c.prices.some((p) => ELECTRONICS.has(p.shop)))
/**
 * The read window a row rests on: a comparison is only as current as its OLDER read, so both
 * ends are printed. One time for two prices would claim the fresher one for both.
 */
const readWindow = (c: { cheapest: { readAt: string | null }; priciest: { readAt: string | null } }) => {
  const a = when(c.cheapest.readAt)
  const b = when(c.priciest.readAt)
  return a === b ? a : `${a} \u2192 ${b}`
}

/**
 * Which shop is out of line with the market, not just which one is cheaper. A shop asking 30%
 * or more above another shop's price for the same model is the one to look at, and the row says
 * so; below that the pair is a normal spread and the column says so instead of inventing a verdict.
 */
const outOfLine = (c: { differencePct: number; priciest: { shop: string } }) =>
  c.differencePct >= 30 ? `${name(c.priciest.shop)} (+${c.differencePct}%)` : 'الفرق عادي'

const electronicsLines = [
  '# مقارنة الإلكترونيات',
  '',
  `${electronics.length} منتج إلكتروني عند أكتر من محل، كل سعر مقروء من صفحة المنتج نفسه ومعاه وقت القراءة. البائع مكتوب جنب السعر لو المحل بيستضيف بائعين تانيين، والسعر اللي مش سعر المحل مش داخل الجدول.`,
  // A recorded change, not a computed one: on 7 Dec 2026 the Samsung A56 row moved from shop-to-shop
  // to shop-to-seller when "Rayashop Mobile" stopped counting as Raya itself. It is printed so the
  // table's own history is visible instead of a row quietly disappearing.
  'صف واحد (سامسونج A56) اتنقل من "محل ضد محل" لـ"محل ضد بائع" لما اسم البائع مابقاش دليل على إنه المحل نفسه.',
  '',
  '| المنتج | الأرخص | الأغلى | الفرق | اتقرأ | مين برّه السوق | ملاحظة |',
  '|---|---|---|---|---|---|---|',
  ...electronics.map(
    (c) =>
      `| ${c.product} | ${side(c.cheapest)} | ${side(c.priciest)} | ${money(c.difference)} (${c.differencePct}%) | ${readWindow(c)} | ${outOfLine(c)} | ${c.note ?? ''} |`,
  ),
  '',
  '**مين برّه السوق:** المحل اللي بيطلب 30% أو أكتر فوق محل تاني على نفس الموديل هو اللي محتاج نظرة، والصف بيسميه. أقل من كده فرق عادي ومش بنخترع حكم.',
  '',
  // Recorded facts about what is NOT in the table, with the date they were read. A named gap is
  // honest; a guessed price is not.
  '**اللي مش في الجدول:**',
  '- كارفور: الصفحة بتفتح، بس موبايل A56 اللي عليها مكتوب "Sold & Delivered by : Radio Talaat" (28,139 ج.م، اتقرأ 07/12 06:02)، يعني بائع على السوق مش كارفور نفسه، فالصف اتسجل باسم البائع ومش داخل المقارنة.',
  '- أمازون: مقفول على مستوى المنصة، فمش مقروء لا الصفحة ولا البائع (16 صف في الدفتر).',
  '',
]
writeFileSync('data/electronics.md', electronicsLines.join('\n'))
console.log(electronicsLines.join('\n'))

console.log(lines.join('\n'))
const byReason = excluded.reduce<Record<string, number>>(
  (m, e) => ({ ...m, [e.reason]: (m[e.reason] ?? 0) + 1 }),
  {},
)
console.log('')
console.log(
  JSON.stringify({
    comparisons: comparisons.length,
    rows: rows.length,
    excluded: byReason,
    blind,
    biggestSaving: comparisons[0]
      ? `${comparisons[0].product.slice(0, 40)}: ${comparisons[0].cheapest.shop} ${comparisons[0].cheapest.price} vs ${comparisons[0].priciest.shop} ${comparisons[0].priciest.price}`
      : null,
  }),
)
