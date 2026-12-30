import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import links from '../worker/coastal-town-links.json' with { type: 'json' }
import previous from '../worker/coastal-mentions.json' with { type: 'json' }
import regions from '../worker/coastal-regions.json' with { type: 'json' }
import waters from '../worker/coastal-water-links.json' with { type: 'json' }
import extra from '../research/coastal/town-links-revisions.json' with { type: 'json' }
import original from '../research/geography/manifests/lists.json' with { type: 'json' }

test('linked towns are distinct, cited, dated and disjoint from earlier selections', () => {
  const editions = new Set()
  for (const [url, m] of Object.entries({ ...original, ...extra })) {
    assert.match(url, /^https:\/\/en\.wikipedia\.org\/wiki\/List_of_shipwrecks_in_/)
    assert.match(m.sha256, /^[0-9a-f]{64}$/)
    assert.ok(Number.isSafeInteger(m.revision))
    editions.add(m.revision)
  }
  const existing = [...Object.values(previous), ...Object.values(regions.towns), ...Object.values(regions.seas), ...regions.archives, ...Object.values(waters)]
  const slugs = new Set(existing.map((r) => r.slug))
  const subjects = new Set(existing.filter((r) => r.date).map((r) => r.name.toLowerCase() + '/' + r.date))
  const roles = new Set()
  for (const [id, r] of Object.entries(links)) {
    assert.match(id, /^gn-\d+$/)
    assert.ok(!Object.hasOwn(previous, id) && !Object.hasOwn(regions.towns, id))
    assert.match(r.date, /^\d{4}-\d\d-\d\d$/)
    assert.equal(new Date(r.date).toISOString().slice(0, 10), r.date)
    assert.ok(editions.has(r.revision))
    assert.match(r.slug, /^[a-z0-9-]{1,100}$/)
    assert.ok(!slugs.has(r.slug), r.slug)
    slugs.add(r.slug)
    const key = r.name.toLowerCase() + '/' + r.date
    assert.ok(!subjects.has(key), r.slug)
    subjects.add(key)
    assert.deepEqual(Object.keys(r).sort(), ['country', 'date', 'name', 'revision', 'role', 'slug', 'town'])
    roles.add(r.role)
  }
  assert.deepEqual([...roles].sort(), ['account', 'departure', 'destination'])
})

test('only reviewed article titles can target a city, even with several ports sharing a name', () => {
  const catalog = new Map()
  const seen = new Set()
  const fold = (s) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const crosswalk = readFileSync('research/coastal/town-links.tsv', 'utf8')
  for (const line of crosswalk.trim().split('\n').slice(1)) {
    const [title, id, town, country] = line.split('\t')
    assert.equal(fold(title.split(',')[0].split(' (')[0]), fold(town))
    assert.ok(!seen.has(title), title)
    seen.add(title)
    catalog.set(id, [town, country])
  }
  for (const [id, row] of Object.entries(links)) assert.deepEqual(catalog.get(id), [row.town, row.country])
})

test('unlinked, uncertain, rescue and voyage references cannot become incident associations', () => {
  execFileSync('python3', ['-B', '-c', String.raw`
import runpy
src = runpy.run_path('research/coastal/town-links.py')
def roles(text):
    return {r[0] for r in src['references'](text.replace('PORT', '<a href="/wiki/Charleston,_South_Carolina">Charleston</a>'))}
assert roles("The barque foundered at PORT.") == {"account"}
assert roles("The ship was probably wrecked off PORT.") == set()
assert roles("The vessel was on a voyage from PORT.") == {"departure"}
assert roles("The vessel was on a voyage from Glasgow to PORT.") == {"destination"}
assert roles("The crew were rescued and taken to PORT.") == set()
assert roles("The cutter was towed back to PORT.") == set()
assert roles("The vessel was abandoned by the crew. It was found at PORT.") == set()
assert roles("The ship was wrecked at Charleston.") == set()
`])
})

const editions = ['Atlas.sqlite', 'World.sqlite', 'edition.sqlite']
test('every new row has an exact public town, a catalog entry on the same day and no chart square', {
  skip: editions.every((f) => existsSync(f)) ? false : 'Requires full editions',
}, async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { record } = await import('../worker/library.js')
  const [atlas, world, edition] = editions.map((f) => new DatabaseSync(f, { readOnly: true }))
  try {
    const cell = atlas.prepare('SELECT 1 FROM atlas WHERE slug=?')
    const town = world.prepare("SELECT name,country FROM gazetteer WHERE kind='city' AND id=?")
    const env = { PACKED: true, CATALOG: {
      prepare: (sql) => ({ bind: (...args) => ({ first: () => edition.prepare(sql).get(...args) }) }),
    } }
    for (const [id, row] of Object.entries(links)) {
      assert.deepEqual({ ...town.get(id) }, { name: row.town, country: row.country })
      assert.equal(cell.get(row.slug), undefined, row.slug)
      const entry = await record(env, row.slug)
      assert.equal(entry?.name, row.name)
      const sources = JSON.parse(entry.detail).sources
      assert.equal(sources.length, 1)
      assert.equal(sources[0].id, 'wiki')
      assert.equal(sources[0].date, row.date)
    }
  } finally {
    for (const db of [atlas, world, edition]) db.close()
  }
})

test('regeneration with both local snapshot directories replays exactly, without network', {
  skip: process.env.GEO_LISTS && existsSync('.staging/town-links-cache') ? false : 'Set GEO_LISTS and supply pinned cache',
}, () => {
  execFileSync('python3', [
    '-B', 'research/coastal/town-links.py', process.env.GEO_LISTS, '.staging/town-links-cache',
  ], { env: { ...process.env, LC_ALL: 'C' } })
})
