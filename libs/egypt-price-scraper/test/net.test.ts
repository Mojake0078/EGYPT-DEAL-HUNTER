import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { BlockedError, HttpError, blockIfShell, defaultIo, isShellPage, MIN_PAGE_BYTES } from '../src/net.js'
import { searchAll } from '../src/search.js'
import type { ShopIo } from '../src/types.js'

/** Carrefour's answer to every path from a datacenter IP: 200, 53 bytes, no text. */
const SHELL = '<!DOCTYPE html>\n<html>\n<body>\n<p></p>\n</body>\n</html>'
const REAL_PAGE = `<html><head><title>Persil 2.5kg</title></head><body>${'<p>Persil powder 2.5 kg - 199.95 EGP</p>'.repeat(20)}</body></html>`

/** A local server standing in for a shop, so the real fetch seam is what gets tested. */
async function withShop<T>(fn: (base: string) => Promise<T>): Promise<T> {
  const server: Server = createServer((req, res) => {
    if (req.url === '/shell') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(SHELL)
    } else if (req.url === '/page') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(REAL_PAGE)
    } else if (req.url === '/json') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{"products":[]}')
    } else {
      res.writeHead(404, { 'content-type': 'text/html' })
      res.end('<html><body>Not found</body></html>')
    }
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as { port: number }
  try {
    return await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise<void>((r) => server.close(() => r()))
  }
}

test('net: an empty page is a shell, not a page', () => {
  assert.equal(isShellPage(SHELL), true)
  assert.equal(isShellPage(''), true)
  assert.equal(isShellPage('<html><body><p></p></body></html>'), true)
  // A stub with nothing but a title is still a stub: there is no page to read.
  assert.equal(isShellPage('<html><head><title>Carrefour</title></head><body></body></html>'), true)
  assert.equal(isShellPage(REAL_PAGE), false)
  // A short JSON body is an answer, not a block: the rule is about pages, not bytes.
  assert.equal(isShellPage('{"products":[]}'), false)
  assert.equal(isShellPage('[]'), false)
  assert.ok(SHELL.length < MIN_PAGE_BYTES)
})

test('net: a body with no page in it is refused as blocked, with its size', () => {
  const e = (() => {
    try {
      blockIfShell('Carrefour', SHELL)
    } catch (err) {
      return err as BlockedError
    }
  })()
  assert.ok(e instanceof BlockedError)
  assert.match(e.message, /Carrefour answered an empty page \(53 bytes, no text\)/)
  assert.equal(blockIfShell('Carrefour', REAL_PAGE), REAL_PAGE)
})

test('net: the real fetch seam turns a 200 empty page into blocked, and leaves a 404 alone', async () => {
  await withShop(async (base) => {
    await assert.rejects(defaultIo.fetchText(`${base}/shell`), (e: unknown) => {
      assert.ok(e instanceof BlockedError, `expected BlockedError, got ${String(e)}`)
      assert.match((e as Error).message, /empty page/)
      return true
    })
    assert.match(await defaultIo.fetchText(`${base}/page`), /Persil powder 2\.5 kg/)
    // A small JSON body still passes through: it is data, not a page.
    assert.equal(await defaultIo.fetchText(`${base}/json`), '{"products":[]}')
    await assert.rejects(defaultIo.fetchText(`${base}/nothing`), (e: unknown) => {
      assert.ok(e instanceof HttpError, `expected HttpError, got ${String(e)}`)
      assert.equal((e as HttpError).status, 404)
      return true
    })
  })
})

test('net: a shop that answers an empty page is reported blocked, not as having no results', async () => {
  await withShop(async (base) => {
    // The shop's own reader asks the seam for a page; the seam answers with the shell.
    const io: ShopIo = { fetchText: () => defaultIo.fetchText(`${base}/shell`) }
    const res = await searchAll('persil 2.5kg', { shops: ['spinneys'], io, pricena: false })
    assert.equal(res.sources.length, 1)
    assert.equal(res.sources[0].status, 'blocked')
    assert.match(res.sources[0].error!, /empty page/)
    assert.equal(res.sources[0].count, 0)
  })
})
