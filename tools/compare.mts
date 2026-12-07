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
import {
  buildComparisons,
  type LedgerRow,
  type SellerOwnership,
} from '../libs/egypt-price-scraper/src/comparison.js'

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
/**
 * The electronics half compares OFFERS, not shops. In Egyptian electronics most listings on a big
 * retailer's site belong to a marketplace seller, so a shop-vs-shop table would be empty and would
 * also answer a question nobody asked: what he can buy, from whom, at what price is the question.
 * Each row names the seller and says whether it is the shop or somebody selling on the shop's site.
 */
const offers = buildComparisons(rows, { includeMarketplaceSellers: true }).comparisons.filter((c) =>
  c.prices.some((p) => ELECTRONICS.has(p.shop)),
)
/**
 * The read window a row rests on: a comparison is only as current as its OLDER read, so both
 * ends are printed. One time for two prices would claim the fresher one for both.
 */
const readWindow = (
  c: { prices: { shop: string }[] } & {
    cheapest: { readAt: string | null }
    priciest: { readAt: string | null }
  },
) => {
  // A real window, not cheapest-to-dearest: the row is only as current as its OLDEST read, so the
  // arrow runs from the earliest read to the latest and never points backwards.
  const times = [c.cheapest.readAt, c.priciest.readAt]
    .filter((t): t is string => !!t)
    .map((t) => new Date(t).getTime())
  if (!times.length) return '؟'
  const lo = when(new Date(Math.min(...times)).toISOString())
  const hi = when(new Date(Math.max(...times)).toISOString())
  // Always both ends, even when they are the same: one column, one shape.
  return `${lo} \u2192 ${hi}`
}

/**
 * Which shop is out of line with the market, not just which one is cheaper. A shop asking 30%
 * or more above another shop's price for the same model is the one to look at, and the row says
 * so; below that the pair is a normal spread and the column says so instead of inventing a verdict.
 */
const outOfLine = (c: { differencePct: number; priciest: { shop: string } }) =>
  c.differencePct >= 30 ? `${name(c.priciest.shop)} (+${c.differencePct}%)` : 'الفرق عادي'

/** A price with the seller and whose stock it is: the shop's own, somebody selling there, or nobody read it. */
const stockAr = (stock: string | null | undefined) => {
  if (!stock) return 'المخزون مش مقروء'
  if (/out_?of_?stock|sold ?out|unavailable/i.test(stock)) return 'خلص'
  return 'متوفر'
}

const offerSide = (p: {
  shop: string
  price: number
  seller: string | null
  sellerOwner: SellerOwnership
  fromApi: boolean
  stock?: string | null
}) => {
  const base = `${name(p.shop)} ${money(p.price)}${p.fromApi ? '\u2020' : ''}`
  // Three owners, three sentences. "The shop itself" is a claim about who is selling, and it is
  // only printed when the seller was read as the shop or the shop's pages carry no seller line.
  // A price whose seller nobody read says so, because the reader would otherwise fill in the
  // shop's name himself, which is the mistake this whole column exists to prevent.
  const who =
    p.sellerOwner === 'shop'
      ? 'المحل نفسه'
      : p.sellerOwner === 'marketplace'
        ? `بائع على السوق: ${p.seller}`
        : 'البائع مش مقروء'
  return `${base} (${who} · ${stockAr(p.stock)})`
}

// Counted over the offers the table below actually prints, not over every offer that survived the
// filters: a ratio at the top that the table contradicts is worse than no ratio at all.
const allOffers = offers.flatMap((c) => [c.cheapest, c.priciest])
const ownCount = allOffers.filter((p) => p.sellerOwner === 'shop').length
const marketCount = allOffers.filter((p) => p.sellerOwner === 'marketplace').length
const unreadCount = allOffers.length - ownCount - marketCount

/** The note, in the language of the page it sits in. Unknown notes are kept and flagged. */
const noteAr = (note: string | null): string => {
  if (!note) return ''
  const parts = note.split('; ')
  const out = parts.map((raw) => {
    const n = raw.trim()
    let m = /^the model codes differ only in their suffix \((.+)\)$/.exec(n)
    if (m) return `أكواد الموديل مختلفة في اللاحقة بس (${m[1]})`
    m = /^the shops' model codes do not match \((.+)\)$/.exec(n)
    if (m) return `أكواد الموديل عند المحلات مش متطابقة (${m[1]})`
    m = /^dream2000: LE 69,990 with a struck-through LE 84,000/.exec(n)
    if (m)
      return 'Dream2000: السعر 69,990 وفيه 84,000 مشطوب جنبه، يعني ده تخفيض 16.7% من قايمة المحل نفسه مش السعر الأصلي، واتقرأ تاني 06:16 والعرض لسه شغال'
    m = /^raya: the page's Seller Information block says Sold By Rayashop Mobile/.exec(n)
    if (m)
      return 'Raya: الصفحة بتقول "Sold By Rayashop Mobile"، يعني بائع على سوق Raya مش Raya Shop نفسه؛ الاسم بيشبه Raya بس ماقدرتش أتأكد إنه المحل'
    m = /^(.+): the page's Seller Information block says Sold By (.+?),/.exec(n)
    if (m) return `${m[1]}: الصفحة بتقول "Sold By ${m[2]}"، يعني بائع على السوق مش المحل نفسه`
    if (/the dearer price is more than double the cheapest/.test(n)) return 'الأغلى أكتر من ضعف الأرخص'
    if (/^the name is Raya-branded/.test(n)) return ''
    if (/^re-read at 06:16 and the offer is still live/.test(n)) return ''
    if (/^carrefour: Carrefour's page names Radio Talaat/.test(n))
      return 'كارفور: الصفحة بتقول إن البائع والموصّل Radio Talaat، يعني عرض على السوق مش مخزون كارفور'
    return `ملاحظة: ${n}`
  })
  return out.filter(Boolean).join('؛ ')
}

const electronicsLines = [
  '# مقارنة الإلكترونيات',
  '',
  '**اللي لقيته الأول:** في إلكترونيات مصر، أغلب اللي معروض على مواقع المحلات الكبيرة بيبقى من بائع تالت مش من المحل نفسه. اللي تحت هو اللي معروض فعلًا: المنتج، مين بيبيعه، وبكام، وكل سعر مقروء من صفحة العرض نفسه ومعاه وقت قراءته.',
  `من ${allOffers.length} عرض في الجدول، ${ownCount} من المحل نفسه و${marketCount} من بائع على السوق${
    unreadCount ? `، و${unreadCount} البائع فيهم مش مقروء` : ''
  }.`,
  '',
  '**الفرق ده بيفرق في إيه:** البائع اللي على السوق مش المحل. الضمان والاسترجاع وخدمة ما بعد البيع بيتبعوا البائع، مش الاسم اللي على الموقع. لما تشوف فرق كبير، شوف مين اللي بيبيع قبل ما تفرح بالفرق.',
  '',
  '| المنتج | الأرخص | الأغلى | الفرق | الفترة اللي اتقرأ فيها (أقدم → أحدث) | مين برّه السوق | ملاحظة |',
  '|---|---|---|---|---|---|---|',
  ...offers.map(
    (c) =>
      `| ${c.product} | ${offerSide(c.cheapest)}${/out_?of_?stock|sold ?out|unavailable/i.test(c.cheapest.stock ?? '') ? ' — **الأرخص مش متوفر للبيع**' : ''} | ${offerSide(c.priciest)} | ${money(c.difference)} (${c.differencePct}%) | ${readWindow(c)} | ${outOfLine(c)} | ${noteAr(c.note)} |`,
  ),
  '',
  '**مين برّه السوق:** العرض اللي بيطلب 30% أو أكتر فوق عرض تاني لنفس الموديل هو اللي محتاج نظرة، والصف بيسميه ببائعه. أقل من كده فرق عادي ومش بنخترع حكم.',
  '',
  // Recorded facts about what is NOT in the table, with the date they were read. A named gap is
  // honest; a guessed price is not.
  '**حاجات لازم تعرفها عن الجدول:**',
  '- أمازون: مقفول على مستوى المنصة، فمش مقروء لا الصفحة ولا البائع (16 صف في الدفتر).',
  '- كارفور: موبايل A56 اللي عليها مكتوب "Sold & Delivered by : Radio Talaat" (28,139 ج.م، اتقرأ 07/12 06:02) فالصف اتسجل باسم البائع وداخل الجدول كبائع على السوق، مش كارفور نفسه.',
  '- الصفوف اللي البائع فيها مش مقروء مابتظهرش هنا خالص، وبتتسجل في الدفتر باسم "البائع مش مقروء" — مش "المحل بيبيع بنفسه".',
  '',
  // The number that matters, said again at the end: it is the finding, not a footnote.
  // Said from the numbers, not from a memory of what the numbers were an hour ago: the share of
  // marketplace offers moved when three B.TECH rows turned out to be B.TECH's own after all.
  `**الرقم اللي يستاهل يتقال تاني:** من ${allOffers.length} عرض، ${ownCount} من المحل نفسه و${marketCount} من بائع على السوق${
    unreadCount ? ` و${unreadCount} البائع فيهم مش مقروء` : ''
  }${
    marketCount > ownCount
      ? '، يعني أكتر من نص اللي شكله كتالوج محل كبير طلع مخزون ناس تانية'
      : '، وده اللي اتقرأ لحد دلوقتي'
  }.`,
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
