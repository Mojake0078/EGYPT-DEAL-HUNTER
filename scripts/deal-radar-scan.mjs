import { Console } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import process from 'node:process'
import { sameModel, searchAll, stockStatusOf } from '../libs/egypt-price-scraper/dist/index.js'

const logger = new Console({ stdout: process.stdout, stderr: process.stderr })
const SHOPS = ['amazon', 'jumia', 'noon']
const SEED_QUERIES = [
  'Samsung Galaxy A56',
  'iPhone 16 128GB',
  'Xiaomi Redmi Note 14',
  'HP laptop 15',
  'Lenovo IdeaPad',
  'AirPods Pro 2',
  'JBL earbuds',
  'Samsung 43 inch TV',
  'air fryer 5L',
  'automatic washing machine',
]

function conditionStatus(title) {
  if (/\b(refurbished|renewed|reconditioned)\b/i.test(title)) return 'REFURBISHED'
  if (/\b(used|pre-owned|second hand)\b/i.test(title)) return 'USED'
  if (/\b(open box|open-box)\b/i.test(title)) return 'OPEN_BOX'
  return 'UNSPECIFIED'
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`
}

function toCsv(rows) {
  const columns = [
    'product_title',
    'shop',
    'price_egp',
    'stock_status',
    'condition_status',
    'source_type',
    'matched_queries',
    'observed_at',
    'deal_assessment',
    'product_url',
  ]
  return [
    columns.join(','),
    ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(',')),
  ].join('\n')
}

function summarizeShopHealth(shops, sourceRuns) {
  const summary = {}

  for (const shop of shops) {
    const outcomes = []
    for (const run of sourceRuns) {
      for (const source of run.sources ?? []) {
        if (source.source === shop) outcomes.push(source)
      }
    }

    const count = (field, value) => outcomes.filter((source) => source[field] === value).length
    summary[shop] = {
      queries: outcomes.length,
      listingsFound: outcomes.reduce((sum, source) => sum + (source.count ?? 0), 0),
      effective: {
        found: count('status', 'found'),
        none: count('status', 'none'),
        blocked: count('status', 'blocked'),
        failed: count('status', 'failed'),
      },
      direct: {
        found: count('directStatus', 'found'),
        none: count('directStatus', 'none'),
        blocked: count('directStatus', 'blocked'),
        failed: count('directStatus', 'failed'),
      },
      pricenaFallback: {
        found: count('fallbackStatus', 'found'),
        none: count('fallbackStatus', 'none'),
        // A blocked fallback is this host's IP being refused, not a defect in the shop.
        blocked: count('fallbackStatus', 'blocked'),
        failed: count('fallbackStatus', 'failed'),
      },
    }
  }

  return summary
}

async function main() {
  const requestedLimit = Number(process.env.DEAL_RADAR_QUERY_LIMIT ?? 3)
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
    throw new Error('DEAL_RADAR_QUERY_LIMIT must be a positive integer')
  }

  // Noon starts answering 403 to rapid repeated searches and Amazon.eg 503, so queries
  // are spaced out. Politeness first: a slow scan that returns data beats a fast one that is blocked.
  const pauseMs = Number(process.env.DEAL_RADAR_QUERY_PAUSE_MS ?? 4000)
  if (!Number.isInteger(pauseMs) || pauseMs < 0) {
    throw new Error('DEAL_RADAR_QUERY_PAUSE_MS must be a non-negative integer')
  }

  const queries = SEED_QUERIES.slice(0, requestedLimit)
  const observedAt = new Date().toISOString()
  const startedAt = observedAt
  const products = new Map()
  const sourceRuns = []

  logger.log(`Deal Radar one-shot scan: ${queries.length} queries across ${SHOPS.join(', ')}`)

  for (const [index, query] of queries.entries()) {
    if (index > 0 && pauseMs > 0) await sleep(pauseMs)
    logger.log(`\nSearching: ${query}`)
    try {
      const result = await searchAll(query, {
        shops: SHOPS,
        timeoutMs: 20_000,
        concurrency: 3,
      })

      sourceRuns.push({ query, sources: result.sources })
      const hasCapacity = /\b\d+(?:\.\d+)?\s?(?:gb|tb)\b/i.test(query)
      const preciseListings = result.listings.filter(
        (listing) => !hasCapacity || sameModel(listing.title, query),
      )
      for (const listing of preciseListings) {
        if (!listing.url || !listing.price || listing.price <= 0) continue
        const key = `${listing.source}|${listing.url}`
        const existing = products.get(key)
        if (existing) {
          existing.matchedQueries.add(query)
          if (listing.price < existing.price_egp) existing.price_egp = listing.price
          continue
        }
        products.set(key, {
          product_title: listing.title,
          shop: listing.store,
          price_egp: listing.price,
          // Read from the shop's own markup by the scraper library; sales counts stay UNKNOWN.
          stock_status: stockStatusOf(listing).toUpperCase(),
          condition_status: conditionStatus(listing.title),
          source_type: listing.via ?? 'direct',
          matchedQueries: new Set([query]),
          observed_at: observedAt,
          deal_assessment: 'INSUFFICIENT_HISTORY',
          product_url: listing.url,
        })
      }

      const found = result.sources.filter((source) => source.status === 'found').length
      const blocked = result.sources.filter((source) => source.status === 'blocked').length
      const failed = result.sources.filter((source) => source.status === 'failed').length
      logger.log(
        `  Listings: ${preciseListings.length} after model matching; stores found: ${found}; blocked: ${blocked}; failed: ${failed}`,
      )
    } catch (error) {
      sourceRuns.push({ query, error: error instanceof Error ? error.message : String(error) })
      logger.error(`  Query failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const rows = [...products.values()]
    .map(({ matchedQueries, ...row }) => ({
      ...row,
      matched_queries: [...matchedQueries].join(' | '),
    }))
    .sort((a, b) => a.price_egp - b.price_egp)

  await mkdir('reports', { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const csvPath = `reports/deal-radar-${stamp}.csv`
  const jsonPath = `reports/deal-radar-${stamp}.json`
  const completedAt = new Date().toISOString()

  const shopHealth = summarizeShopHealth(SHOPS, sourceRuns)

  const report = {
    project: 'EGYPT DEAL HUNTER',
    startedAt,
    completedAt,
    shops: SHOPS,
    queries,
    queryPauseMs: pauseMs,
    uniqueListings: rows.length,
    shopHealth,
    sourceRuns,
    assessmentNote:
      'Prices are live observations, not verified discounts. Deal verification requires historical price snapshots.',
    notes: [
      'stock_status comes from each shop page: a buy box or a buyable flag means IN_STOCK, an out-of-stock marker means OUT_OF_STOCK, anything else is UNKNOWN.',
      ...(Object.values(shopHealth).some((health) => health.pricenaFallback.blocked > 0)
        ? ['The Pricena fallback refused this host (Cloudflare), so it contributed no offers.']
        : []),
    ],
    listings: rows,
  }

  await writeFile(csvPath, toCsv(rows), 'utf8')
  await writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8')

  logger.log(`\nSaved ${rows.length} unique listings:`)
  logger.log(`  CSV:  ${csvPath}`)
  logger.log(`  JSON: ${jsonPath}`)
  logger.log('Per-shop health summary:')
  for (const [shop, health] of Object.entries(shopHealth)) {
    logger.log(
      `  ${shop}: ${health.listingsFound} offers; direct blocked=${health.direct.blocked}, direct failed=${health.direct.failed}; Pricena fallback found=${health.pricenaFallback.found}, blocked=${health.pricenaFallback.blocked}`,
    )
  }
  logger.log('Deal assessment: insufficient history; no discount claims are made.')
}

main().catch((error) => {
  logger.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
