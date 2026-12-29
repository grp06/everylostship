import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { database } from './local.js'
import { features, search, record } from '../worker/library.js'
import worker from '../worker/index.js'

const base = 'https://everylostship.com'
function setup() {
  const env = { DB: database(), CATALOG: database() }
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  return { env, fetch: (path, method = 'GET') => worker.fetch(new Request(base + path, { method }), env) }
}
test('stories keep their original citations, dates, questions and distinction from short entries', async () => {
  const { fetch } = setup()
  for (const f of features.values()) {
    const url = '/wrecks/' + f.slug
    const res = await fetch(url),
      text = await res.text()
    assert.equal(res.status, 200)
    assert(text.includes('href="' + base + url + '"'))
    assert.equal(text.match(/Help check this with AI/g)?.length, 1)
    assert(text.includes('href="/donate?target=ship/' + f.slug + '"'))
    assert(text.includes('href="/contribute?ship=w%3A' + f.slug + '"'))
    assert(text.indexOf('id="research"') < text.indexOf('id="records"'))
    assert(text.includes('Sources'))
    assert(text.includes('application/ld+json'))
    assert(!text.includes('noindex'))
    assert(!text.includes('undefined'))
    assert.equal((await fetch(url, 'HEAD')).body, null)
    const d = await (await fetch('/api' + url)).json()
    assert.equal(d.name, f.name)
    assert.equal(d.question, f.question)
    if (f.slug === 'rms-titanic-1912') {
      assert(text.includes('pull alongside Carpathia?</h2>'))
      assert(text.includes('Look for a passenger’s diary'))
    }
    assert.deepEqual(
      new Set(d.sources.map((x) => JSON.stringify([x.id, x.name, x.date || '']))),
      new Set(f.match.map((x) => JSON.stringify(x))),
    )
    if (f.slug === 'rms-carpathia-1918') {
      assert.equal(d.sources.length, 3)
      assert.equal(d.sources.filter((x) => x.status === 'dead').length, 1)
    }
  }
  const j = await (await fetch('/wrecks/ss-justicia-1918')).text()
  assert(j.includes('19 July 1918') && j.includes('20 July 1918'))
  const c = await (await fetch('/api/wrecks/hms-curacoa-1942')).json()
  assert.equal(c.sources.filter((s) => s.id === 'ie').length, 2)
  assert.equal((await (await fetch('/api/wrecks?q=Laurentic')).json()).items.length, 2)
  const r = await (await fetch('/api/wrecks?q=rajputana')).json()
  const t = await (await fetch('/wrecks/' + r.items[0].slug)).text()
  assert(t.includes('noindex,follow') && t.includes('Possible matches'))
})
test('sitemap, public API, regions and private inputs', async () => {
  const { fetch } = setup()
  assert((await (await fetch('/sitemap.xml')).text()).includes('sitemaps/pages.xml'))
  const pages = await (await fetch('/sitemaps/pages.xml')).text()
  assert(!/proposals|contribute|finding\//.test(pages))
  for (const f of features.values()) assert(pages.includes('/wrecks/' + f.slug + '<'))
  for (const path of [
    '/sources',
    '/investigations/',
    '/wrecks?view=cases',
    '/regions',
    '/wrecks?view=histories',
    '/proposals',
    '/regions/great-lakes',
    '/contribute',
    '/wrecks',
  ]) {
    const r = await fetch(path)
    assert.equal(r.status, 200, path)
  }
  for (const path of ['/wrecks/absent', '/regions/dubious', '/proposals/bad', '/sitemaps/matches-99.xml'])
    assert.equal((await fetch(path)).status, 404)
  for (const path of ['/api/wrecks?region=fake', '/api/wrecks?year=abc', '/api/wrecks?after=bad'])
    assert.equal((await fetch(path)).status, 400)
  const d = await (await fetch('/api/wrecks?q=SS%20Justicia%201918')).json()
  assert.equal(d.items[0].slug, 'ss-justicia-1918')
  const query = await (await fetch('/wrecks?q=%22%3E%3Cscript%3E')).text()
  assert(!query.includes('"><script>'))
  assert(query.includes('noindex'))
})
test('packed read crosses a key boundary, distinguishes missing slugs and advances its cursor', async () => {
  const { env } = setup()
  env.PACKED = true
  env.CATALOG.db.exec('CREATE TABLE blocks(hi TEXT PRIMARY KEY,payload TEXT NOT NULL) WITHOUT ROWID;')
  const block = (k, v) => env.CATALOG.db.prepare('INSERT INTO blocks VALUES(?,?)').run(k, JSON.stringify(v))
  const rows = Array.from({ length: 96 }, (_, i) => {
    const slug = 'test-' + String(i).padStart(2, '0')
    return ['n|test!' + slug, [slug, 'Test', 1880, 'Ireland', 'Schooner', 'ie', 1]]
  })
  block(rows[47][0], rows.slice(0, 48))
  block(rows.at(-1)[0], rows.slice(48))
  block('s|test-95', [['test-95', 'Test', 1880, 'Ireland', 'Schooner', 'test', { sources: [] }]])
  const seen = []
  let after = null
  do {
    const r = await search(env, { q: 'Test', limit: 30, after: after || '' })
    seen.push(...r.items.map((x) => x.slug))
    after = r.after
  } while (after && seen.length < 120)
  assert.equal(seen.length, 96)
  assert.equal(new Set(seen).size, 96)
  assert.equal((await record(env, 'test-95')).year, 1880)
  assert.equal(await record(env, 'test-94'), null)
})

test('retired indexes preserve public filters and point to one place per task', async () => {
  const { fetch } = setup()
  for (const [old, destination] of [
    ['/investigations', '/investigations/'],
    ['/discoveries', '/community.html?view=findings'],
    ['/histories?q=Malmi&task=voyage&page=2&key=secret', '/wrecks?view=histories&q=Malmi&task=voyage&page=2'],
    ['/histories/index.html', '/wrecks?view=histories'],
    ['/histories/', '/wrecks?view=histories'],
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const res = await fetch(old, method)
      assert.equal(res.status, 308)
      assert.equal(res.headers.get('location'), destination)
      if (destination.startsWith("/community.html")) assert(readFileSync("public/community.html").length)
      else assert.equal((await fetch(destination)).status, 200, destination)
    }
  }
  const cases = await (await fetch('/wrecks?view=cases&q=Baltic&show=open')).text()
  assert.match(cases, /href="\/wrecks\/malmi-1979-10ff53a41266#study"/)
  const all = await (await fetch('/wrecks?view=cases')).text()
  assert.match(all, /Unsolved \(43\)/)
  assert.match(all, /All \(100\)/)
  assert.match(all, /view=cases&amp;page=2/)
})
