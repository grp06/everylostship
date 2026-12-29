import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { regionalLeads } from '../worker/coastal-regions.js'
import regions from '../worker/coastal-regions.json' with { type: 'json' }

const leadFor = (name) => regionalLeads({ waters: [{ name }] })
const archiveTown = { id: 'gn-6324729', country: 'CA', name: 'Halifax' }
const port = { name: 'Dover', country: 'GB', id: 'gn-2651048' }

test('a named water brings a source lead without turning a broad reading into a chart report', () => {
  const [lead] = leadFor('Gulf of Mexico')
  assert.equal(lead.name, 'Speedwell')
  assert.equal(lead.year, 1920)
  assert.match(lead.basis, /wider Gulf of Mexico/)
  assert.match(lead.basis, /different part|elsewhere/)
  assert.match(lead.question, /possible match.*26.*1920/)
  for (const unrelated of ['North Atlantic Ocean', 'Atlantic Ocean', 'Gulf of Nowhere', 'Mexico', 'constructor'])
    assert.deepEqual(leadFor(unrelated), [])
})

test('a port requires an exact gazetteer ID among towns in the circle', () => {
  const [row] = regionalLeads({ towns: [port] })
  assert.match(row.basis, /Dover/)
  assert.match(row.basis, /second source/)
  assert.deepEqual(regionalLeads({ nearbyContextOnly: [port, archiveTown] }), [])
  assert.deepEqual(regionalLeads({ towns: [{ ...port, id: 'gn-4142290', country: 'US' }] }), [])
  assert.deepEqual(regionalLeads({ towns: [{ ...port, name: 'Deal' }] }), [])
  assert.deepEqual(regionalLeads({ towns: [{ ...port, country: 'SG' }] }), [])
  assert.deepEqual(regionalLeads({ towns: [port, port] }), [row])
})

test('a regional register requires an in-circle town in that subdivision, even with homonyms', () => {
  const [lead] = regionalLeads({ towns: [archiveTown, archiveTown] })
  assert.equal(lead.area, 'Nova Scotia')
  assert.match(lead.basis, /collection|register/)
  assert.deepEqual(regionalLeads({ towns: [{ ...archiveTown, id: 'gn-6173331', name: 'Vancouver' }] }), [])
  assert.deepEqual(regionalLeads({ towns: [{ ...archiveTown, id: 'gn-2647632', country: 'GB' }] }), [])
  const areas = regionalLeads({ towns: [port, archiveTown], waters: [{ name: 'English Channel' }] })
  assert.deepEqual(areas.map((r) => r.area), ['Dover', 'English Channel', 'Nova Scotia'])
})

test('all regional suggestions use checkable links with no coordinates, distances or cell identifiers', () => {
  const rows = [
    ...Object.keys(regions.seas).flatMap(leadFor),
    ...Object.entries(regions.towns).flatMap(([id, { place: name, country }]) =>
      regionalLeads({ towns: [{ id, name, country }] })),
    ...regions.archives.flatMap(({ towns, country }) =>
      regionalLeads({ towns: [{ id: towns[0], country }] })),
  ]
  const ids = new Set()
  for (const row of rows) {
    assert.match(row.slug, /^[a-z0-9-]+$/)
    assert.equal(row.href, '/wrecks/' + row.slug)
    assert.equal(new URL(row.url).protocol, 'https:')
    if (row.publisher === 'Wikipedia contributors') {
      assert.match(row.url, /^https:\/\/en\.wikipedia\.org\/w\/index\.php\?oldid=\d+#\d{1,2}_[a-zA-Z]+$/)
      assert.match(row.basis, /list/)
    } else {
      assert.match(row.basis, /collection|register/)
    }
    if (row.scan) {
      assert.match(row.scan, /^https:\/\/archive\.org\/download\/HECCR1890\/\d{4}\.pdf#page=\d+$/)
      assert.match(row.question, /possible match/)
      assert.ok(row.scan.endsWith(row.year + '.pdf#page=' + row.question.match(/PDF page (\d+)/)[1]))
    }
    assert.ok(row.question.includes('?') && row.basis.includes(row.area))
    assert.doesNotMatch(JSON.stringify(row), /\b(lat|lon|latitude|longitude|cell|south|west|km|grid|marker)\b[" ]?:/i)
    assert.ok(!ids.has(row.slug))
    ids.add(row.slug)
  }
  assert.equal(ids.size, Object.keys(regions.seas).length + Object.keys(regions.towns).length + regions.archives.length)
})

const files = ['index.sqlite', 'World.sqlite', 'Atlas.sqlite', 'edition.sqlite']
test('rebuild matches the read-only editions and every lead has a public record outside the map', {
  skip: files.every((file) => existsSync(file)) ? false : 'Requires full public editions',
}, async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { buildRegions } = await import('../research/coastal/regions.mjs')
  const { record } = await import('../worker/library.js')
  const [index, world, atlas, catalog] = files.map((file) => new DatabaseSync(file, { readOnly: true }))
  const env = { PACKED: true, CATALOG: {
    prepare: (sql) => ({ bind: (...args) => ({ first: () => catalog.prepare(sql).get(...args) }) }),
  } }
  try {
    assert.deepEqual(buildRegions(index, world), regions)
    const atlasHit = atlas.prepare('SELECT 1 FROM atlas WHERE slug=?')
    for (const row of [...Object.values(regions.seas), ...Object.values(regions.towns), ...regions.archives]) {
      assert.equal(atlasHit.get(row.slug), undefined, row.slug)
      const entry = await record(env, row.slug)
      assert.equal(entry.name, row.name)
      assert.equal(entry.year, row.year)
      assert.equal(JSON.parse(entry.detail).sources.length, 1)
    }
  } finally {
    for (const db of [index, world, atlas, catalog]) db.close()
  }
})
