import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parseDocument, DomUtils } from 'htmlparser2'
import { collection, labels } from '../research/investigations/collection.js'
import plates from '../research/investigations/plates.json' with { type: 'json' }
import reviewed from '../research/newspapers/reviewed/gale.json' with { type: 'json' }
import { database } from './local.js'
import { readingBySlug } from '../worker/reader.js'
import worker from '../worker/index.js'

const get = (path, env = {}, method = 'GET') =>
  worker.fetch(new Request('https://everylostship.com' + path, { method }), env)

test('each reading links to named sources and each event to real profiles in its region', () => {
  const slugs = new Set()
  const ids = new Set()
  for (const s of collection) {
    assert.match(s.id, /^[a-z]+$/)
    assert(!ids.has(s.id))
    ids.add(s.id)
    assert(plates[s.id].rights && plates[s.id].creator && plates[s.id].alt)
    assert.equal(new Set(s.ships.map((v) => v.name)).size, s.ships.length)
    assert.deepEqual(new Set(s.ships.map((v) => v.area)), new Set(Object.keys(labels[s.id])))
    const sources = new Set(s.sources.map((r) => r.id))
    assert.equal(s.sources.length, sources.size)
    for (const r of s.sources) {
      assert.match(r.id, /^[a-z0-9-]+$/)
      assert(r.note && r.publisher && r.title)
      assert.equal(new URL(r.url).protocol, 'https:')
      if (r.transcript) assert(r.rights)
      if (r.image) assert(r.alt && r.transcript)
    }
    const cited = new Set()
    for (const part of [s.comparison.left, s.comparison.right, ...s.ships, ...s.timeline]) {
      assert(part.refs.length > 0)
      for (const id of part.refs) cited.add(id)
    }
    assert.deepEqual(cited, sources)
    for (const e of s.timeline) {
      assert(e.ships.length)
      for (const name of e.ships)
        assert(
          s.ships.some((v) => v.name === name),
          name,
        )
    }
    for (const v of s.ships) {
      assert(v.story && v.role && v.question.endsWith('?'), v.name)
      if (v.slug) {
        assert.match(v.slug, /^[a-z0-9-]+$/)
        assert(!slugs.has(v.slug), v.slug)
        slugs.add(v.slug)
      }
    }
  }
  assert(collection.length >= 10 && slugs.size >= 100)
  assert.equal(collection[0].id, 'gale')
  assert.deepEqual(
    new Set(collection[0].ships.map((v) => v.slug)),
    new Set(reviewed.cases.map((v) => v.slug)),
  )
})

test('the reader coexists with community investigations and exposes only static pages in the sitemap', async (t) => {
  const DB = database()
  t.after(() => DB.db.close())
  const sitemap = await (await get('/sitemaps/pages.xml', { DB })).text()
  const old = await (await get('/investigations')).text()
  assert.match(old, /Open investigations/)
  assert.match(old, /href="\/investigations\/"/)
  const index = await (await get('/investigations/')).text()
  assert.match(index, /Read the investigation/)
  for (const path of ['/investigations/', ...collection.map((s) => '/investigations/' + s.id)]) {
    assert(sitemap.includes(path + '</loc>'))
    if (path !== '/investigations/') assert(index.includes('href="' + path + '"'), path)
    const response = await get(path + '?s=private-test-string')
    const html = await response.text()
    assert.equal(response.status, 200, path)
    assert.equal((await get(path, {}, 'HEAD')).body, null)
    assert.match(response.headers.get('cache-control'), /^public/)
    assert(!/private-test-string|undefined|NaN/.test(html))
    assert(html.includes('rel="canonical" href="https://everylostship.com' + path + '"'))
    const elements = DomUtils.findAll(() => true, parseDocument(html).children)
    const anchors = elements.map((e) => e.attribs.id).filter(Boolean)
    const ids = new Set(anchors)
    assert.equal(anchors.length, ids.size, path)
    for (const e of elements) {
      const { href, src } = e.attribs
      if (href?.startsWith('#')) assert(ids.has(href.slice(1)), href)
      const asset = src || href
      if (asset?.startsWith('/investigations/') && asset.includes('.'))
        assert(readFileSync('public' + asset).length > 0, asset)
    }
    const s = collection.find((x) => path.endsWith('/' + x.id))
    if (s) {
      assert.equal(elements.filter((e) => e.name === 'details').length, s.ships.length)
      assert.equal(anchors.filter((x) => x.startsWith('step-')).length, s.timeline.length)
      for (const v of s.ships)
        if (v.slug) {
          assert(html.includes('/wrecks/' + v.slug + '#research'))
          const [link, fragment] = readingBySlug.get(v.slug).path.split('#')
          assert.equal(link, path)
          assert(ids.has(fragment))
        }
    }
  }
})
