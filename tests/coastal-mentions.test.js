import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import mentions from '../worker/coastal-mentions.json' with { type: 'json' }
import regions from '../worker/coastal-regions.json' with { type: 'json' }
import { mentionLeads } from '../worker/coastal-mentions.js'

const towns = Object.entries(mentions).map(([id, { town: name, country, role }]) => ({ id, name, country, role }))
const voyage = towns.find((row) => row.role === 'departure')
const destination = towns.find((row) => row.role === 'destination')
const accounts = towns.filter((row) => row.role === 'account')

test('only exact in-circle town identities qualify, even across ports with the same name', () => {
  const [town] = accounts
  assert.deepEqual(mentionLeads({ nearbyContextOnly: [town], waters: [town] }), [])
  assert.deepEqual(mentionLeads({ towns: [{ ...town, id: 'unknown' }] }), [])
  assert.deepEqual(mentionLeads({ towns: [{ ...town, name: town.name + ' Bay' }] }), [])
  assert.deepEqual(mentionLeads({ towns: [{ ...town, country: 'ZZ' }] }), [])
  const portland = towns.filter((r) => r.name === 'Portland' && r.country === 'US')
  const hits = mentionLeads({ towns: portland })
  assert.equal(hits.length, 2)
  assert.notEqual(hits[0].slug, hits[1].slug)
})

test('incident mentions outrank voyage links, with no duplicated leads or mapped claims', () => {
  const ports = [destination, voyage, voyage, accounts[0], accounts[0], accounts[1]]
  const rows = mentionLeads({ towns: ports })
  assert.deepEqual(rows.map((r) => r.area), [accounts[0].name, accounts[1].name, destination.name])
  assert.match(rows[0].basis, /account.*incident/)
  assert.match(rows[2].basis, /destination/)
  assert.match(mentionLeads({ towns: [voyage] })[0].basis, /departure/)
  assert.equal(new Set(rows.map((r) => r.slug)).size, 3)
})

test('each distinct reading has one unmapped catalog link, a dated source and a next question', () => {
  const ids = new Set([
    ...Object.values(regions.towns), ...Object.values(regions.seas), ...regions.archives,
  ].map((r) => r.slug))
  const months = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' })
  for (const town of towns) {
    const raw = mentions[town.id]
    const [r] = mentionLeads({ towns: [town] })
    assert.ok(['account', 'departure', 'destination'].includes(raw.role))
    assert.equal(r.role, raw.role)
    assert.equal(r.area, town.name)
    assert.ok(r.basis.includes(r.area) && r.question.includes('?'))
    assert.match(r.slug, /^[a-z0-9-]{1,100}$/)
    assert.equal(r.href, '/wrecks/' + r.slug)
    assert.equal(r.publisher, 'Wikipedia contributors')
    const date = new Date(raw.date)
    assert.equal(r.year, date.getUTCFullYear())
    const anchor = date.getUTCDate() + '_' + months.format(date)
    assert.match(String(raw.revision), /^\d{8,12}$/)
    assert.equal(r.url, 'https://en.wikipedia.org/w/index.php?oldid=' + raw.revision + '#' + anchor)
    assert.ok(!ids.has(r.slug), r.slug)
    ids.add(r.slug)
    assert.deepEqual(Object.keys(r).sort(), ['area', 'basis', 'href', 'name', 'publisher', 'question', 'role', 'slug', 'url', 'year'])
  }
})

const files = ['World.sqlite', 'Atlas.sqlite', 'edition.sqlite']
test('all names and IDs belong to the public editions and none of these ships is mapped', {
  skip: files.every((f) => existsSync(f)) ? false : 'Requires the public editions',
}, async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { record } = await import('../worker/library.js')
  const [world, atlas, edition] = files.map((f) => new DatabaseSync(f, { readOnly: true }))
  const env = { PACKED: true, CATALOG: {
    prepare: (sql) => ({ bind: (...args) => ({ first: () => edition.prepare(sql).get(...args) }) }),
  } }
  try {
    const port = world.prepare("SELECT name,country FROM gazetteer WHERE id=? AND kind='city'")
    const hit = atlas.prepare('SELECT 1 FROM atlas WHERE slug=?')
    for (const { id, name, country } of towns) {
      const { slug, date, name: vessel } = mentions[id]
      assert.deepEqual({ ...port.get(id) }, { name, country })
      assert.equal(hit.get(slug), undefined, slug)
      const row = await record(env, slug)
      assert.equal(row.name, vessel, slug)
      assert.equal(row.year, Number(date.slice(0, 4)), slug)
      const sources = JSON.parse(row.detail).sources
      assert.equal(sources.length, 1)
      assert.equal(sources[0].id, 'wiki')
      assert.equal(sources[0].date, date, slug)
    }
  } finally {
    for (const db of [world, atlas, edition]) db.close()
  }
})
