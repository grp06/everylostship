import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import worker from '../worker/index.js'
import { database } from './local.js'
import { client, documents, initial, owner } from './coast-flow.js'
import { investigations } from '../worker/questions.js'
import { notes } from '../worker/story-notes.js'
import areas from '../worker/story-areas.json' with { type: 'json' }

const get = (p, env = {}, opts = {}) =>
  worker.fetch(new Request('https://everylostship.com/discover' + p, opts), env)
test('the index, links, citations and art cover every published study', async () => {
  const sitemap = await (await get('/sitemap.xml')).text()
  const pages = new Set()
  for (let n = 1; n <= Math.ceil(investigations.size / 12); n++) {
    const html = await (await get('?page=' + n)).text()
    for (const [, slug] of html.matchAll(/class="card" href="\/discover\/([^"]+)"/g)) {
      assert(!pages.has(slug))
      pages.add(slug)
    }
  }
  assert.deepEqual(pages, new Set(investigations.keys()))
  assert.equal(Object.keys(areas).length, pages.size)
  assert.equal(Object.keys(notes).length, 24)
  for (const [slug, s] of investigations) {
    assert.ok(areas[slug])
    assert.equal(!!notes[slug], s.outcome === 'conflict')
    const path = '/' + slug
    const r = await get(path + '?token=secret')
    assert.equal(r.status, 200)
    const html = await r.text()
    assert(!html.includes('secret'))
    assert.ok(sitemap.includes('/discover' + path + '</loc>'))
    assert.ok(html.includes('rel="canonical" href="https://everylostship.com/discover' + path + '"'))
    assert.ok(
      html.includes('property="og:image" content="https://everylostship.com/stories/' + slug + '.jpg"'),
    )
    assert.ok(html.includes('study=' + slug))
    assert.ok(html.includes('/wrecks/' + slug))
    for (const [, link] of s.links)
      assert.ok(html.includes(link.replaceAll('&', '&amp;').replaceAll("'", '&#39;')), link)
    const preview = readFileSync('public/stories/' + slug + '.jpg')
    assert.equal(preview.readUInt16BE(0), 0xffd8)
    assert.equal(readFileSync('public/stories/' + slug + '.webp').toString('ascii', 8, 12), 'WEBP')
  }
})
test('search is escaped, bad links fail closed, random picks are uncached', async () => {
  const html = await (await get('?q=%22%3E%3Cscript%3E&show=constructor')).text()
  assert(!html.includes('"><script>'))
  assert.equal((await get('', {}, { method: 'HEAD' })).body, null)
  assert.equal((await get('/no-such-study')).status, 404)
  assert.equal((await get('/shared/invalid')).status, 404)
  assert.equal((await get('/random')).headers.get('cache-control'), 'no-store')
  assert.equal((await get('/shared?after=bad')).status, 404)
  assert.equal((await get('/area?lat=30&lat=25&lon=14&radiusKm=30')).status, 400)
  assert.equal((await get('/area?lat=9&lon=1&radiusKm=1&private=1')).status, 400)
})
test('only published contributions appear on a public link, including after withdrawal and restoration', async (t) => {
  const DB = database()
  t.after(() => DB.db.close())
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert(documents.has(url))
    return new Response(documents.get(url))
  })
  const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
  const a = await owner(call)
  const n = await a.save(initial)
  const list = async () => (await get('/shared', { DB })).text()
  assert(!(await list()).includes('href="/discover/shared/'))
  await a.share(n.id)
  const [{ id }] = (await call('/api/investigations')).investigations
  const path = '/shared/' + id
  assert((await list()).includes('/discover' + path))
  const response = await get(path, { DB })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('x-robots-tag'), 'noindex')
  const html = await response.text()
  assert(html.includes(initial.url))
  assert(
    !html.includes(a.key) &&
      !html.includes(a.session.key) &&
      !html.includes(initial.excerpt) &&
      !html.includes(initial.reasoning),
  )
  await a.share(n.id, false)
  assert.equal((await get(path, { DB })).status, 404)
  assert(!(await list()).includes(id))
  await a.share(n.id, true)
  assert.equal((await get(path, { DB })).status, 200)
})
test(
  'public reports and atlas routes resolve against the full geographic edition',
  { skip: !existsSync('edition.sqlite') || !existsSync('Atlas.sqlite') || !existsSync('World.sqlite') },
  async (t) => {
    const DB = database(),
      CATALOG = database()
    t.after(() => {
      DB.db.close()
      CATALOG.db.close()
    })
    const env = { DB, CATALOG, PACKED: true, WORLD_INDEX: true }
    for (const [name, file] of Object.entries({ catalog: 'edition', mapping: 'Atlas', world: 'World' }))
      CATALOG.db.exec("ATTACH DATABASE '" + file + ".sqlite' AS " + name)
    for (const [slug, { lat, lon }] of Object.entries(areas)) {
      const result = await get('/ship/' + slug, env)
      assert.equal(result.status, 200, slug)
      assert((await result.text()).includes('ship=' + slug), slug)
      const d = await worker.fetch(
        new Request('https://everylostship.com/api/atlas?lat=' + lat + '&lon=' + lon + '&radiusKm=25'),
        env,
      )
      assert(
        (await d.json()).studies.some((s) => s.slug === slug),
        slug,
      )
    }
    const last = CATALOG.db
      .prepare('SELECT slug FROM atlas WHERE y=200 AND x=-23 ORDER BY id DESC LIMIT 1')
      .get()
    const focus = async (lat, lon) =>
      (
        await worker.fetch(
          new Request(
            `https://everylostship.com/api/atlas?lat=${lat}&lon=${lon}&radiusKm=1&focus=${last.slug}`,
          ),
          env,
        )
      ).json()
    const dense = await focus(50.125, -5.625)
    assert(dense.next && !dense.records.some((r) => r.slug === last.slug))
    assert.equal(dense.focus.slug, last.slug)
    assert.equal((await focus(0, 0)).focus, null)
    for (const path of [
      '?lat=25&lon=190&radiusKm=20',
      '?lat=20&lon=15&radiusKm=0',
      '?lat=0&lon=0&radiusKm=250.9',
    ])
      assert.equal((await get('/area' + path, env)).status, 400)
    assert.equal((await get('/ship/not-a-ship', env)).status, 404)
    assert.match(await (await get('/area?lat=0&lon=-160&radiusKm=1', env)).text(), /no mapped reports/)
  },
)
