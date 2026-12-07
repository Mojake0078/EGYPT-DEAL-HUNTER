import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeAnswers, sourceReport } from '../src/source-report.js'

test('source report: a blocked shop is named, not dropped, and keeps its reason', () => {
  const r = sourceReport([
    { q: 'persil', blocked: ['carrefour'], failed: ['btech'] },
    { q: 'ariel', blocked: ['carrefour'] },
  ])
  assert.deepEqual(r.blocked, [{ shop: 'carrefour', status: 'blocked', queries: 2, error: null }])
  assert.deepEqual(r.failed, [{ shop: 'btech', status: 'failed', queries: 1, error: null }])
  assert.equal(r.queries, 2)
})

test('source report: the reason travels with the shop when the sweep kept full outcomes', () => {
  const r = sourceReport([
    {
      q: 'persil',
      sources: [
        {
          source: 'carrefour',
          status: 'blocked',
          error: 'Carrefour answered an empty page (53 bytes, no text)',
        },
        { source: 'spinneys', status: 'found' },
      ],
    },
  ])
  assert.equal(r.blocked[0].shop, 'carrefour')
  assert.match(r.blocked[0].error!, /empty page \(53 bytes/)
  assert.equal(
    describeAnswers(r),
    'blocked: carrefour (1 queries: Carrefour answered an empty page (53 bytes, no text)) | failed: none',
  )
})

test('source report: a registry shop no line mentions is reported as never asked', () => {
  const r = sourceReport([{ q: 'persil', blocked: ['carrefour'] }], ['carrefour', 'spinneys', 'metro'])
  assert.deepEqual(r.missing, ['spinneys', 'metro'])
  assert.match(describeAnswers(r), /never asked: spinneys, metro/)
})

test('source report: nothing blocked says so, rather than saying nothing', () => {
  assert.equal(describeAnswers(sourceReport([{ q: 'persil' }])), 'blocked: none | failed: none')
})
