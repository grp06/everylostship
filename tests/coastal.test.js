import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { withAtlas } from '../research/coastal/local.mjs'
import { archiveSearch, coastalDiscovery, mappedQuestion, readings } from '../worker/coastal.js'
import sources from '../worker/coastal-sources.json' with { type: 'json' }
import regions from '../worker/coastal-regions.json' with { type: 'json' }
import collections from '../worker/coastal-archives.json' with { type: 'json' }

const load = (name) => JSON.parse(readFileSync('research/coastal/' + name + '.json'))
const [id, port] = Object.entries(sources.ports)[0]
const town = { id, name: port.town, country: port.country }
const scope = (p) => new URLSearchParams({ lat: p.lat, lon: p.lon, radiusKm: p.radiusKm })

test('readings require the atlas town, name and country and have no map geometry', () => {
  assert.deepEqual(readings({ nearbyContextOnly: [town] }), [])
  assert.deepEqual(readings({ towns: [{ ...town, name: 'Namesake' }] }), [])
  assert.deepEqual(readings({ towns: [{ ...town, country: 'XX' }] }), [])
  assert.deepEqual(readings({ towns: [town] }), port.readings)
  assert.ok(readings({ towns: Object.entries(sources.ports).map(([id, r]) =>
    ({ id, name: r.town, country: r.country })) }).length <= 3)
  for (const r of Object.values(sources.ports).flatMap((p) => p.readings)) {
    assert.equal(new URL(r.url).protocol, 'https:')
    assert.match(r.title, /\?$/)
    assert.ok(['local', 'region'].includes(r.scope))
    assert.ok(r.publisher && r.summary && r.vessel && Number.isInteger(r.year))
    if (r.href) assert.match(r.href, /^\/wrecks\/[a-z0-9-]{1,100}$/)
    for (const field of ['lat', 'lon', 'south', 'west', 'grid', 'marker', 'scopeId', 'evidence'])
      assert.ok(!(field in r))
  }
})

test('local accounts precede regional context without losing the nearest port order', () => {
  const ports = Object.entries(sources.ports)
  const city = ([id, port]) => ({ id, name: port.town, country: port.country })
  const regional = ports.find(([, p]) => p.readings.every((r) => r.scope === 'region'))
  const local = ports.filter(([, p]) => p.readings.length === 1 && p.readings[0].scope === 'local')
  const ordered = readings({ towns: [regional, local[0], local[1]].map(city) })
  assert.deepEqual(ordered, [local[0][1].readings[0], local[1][1].readings[0], regional[1].readings[0]])
})

test('only a report on the current page can open a comparison, including for namesakes', async () => {
  const slug = Object.keys(sources.questions)[0]
  const other = { name: 'Same name', year: 1901, slug: 'another-vessel' }
  assert.equal(await mappedQuestion({}, []), undefined)
  assert.equal(await mappedQuestion({}, [other]), undefined)
  const chosen = await mappedQuestion({}, [other, { slug }])
  assert.equal(chosen.slug, slug)
  assert.equal(chosen.question, sources.questions[slug].question)
  assert.equal(new URL(chosen.source.url).protocol, 'https:')
})

test('outside context cannot create an account or send a search, and a named sea cannot supply a marker', () => {
  const result = coastalDiscovery({ nearbyContextOnly: [town] })
  assert.equal(result.archive, undefined)
  assert.equal(result.otherTown, undefined)
  assert.equal(result.mapped, undefined)
  assert.deepEqual(result.readings, [])
  const name = Object.keys(regions.seas)[0]
  const broad = coastalDiscovery({ waters: [{ name }] })
  assert.equal(broad.regional[0].slug, regions.seas[name].slug)
  assert.equal(broad.mapped, undefined)
  assert.equal(broad.wider, undefined)
})

test('manual searches send only a safely encoded place name and shipping term to a known archive', () => {
  assert.equal(archiveSearch({ nearbyContextOnly: [town] }), undefined)
  const fallback = collections.filter((a) => a.countries.includes('*'))
  assert.equal(fallback.length, 1)
  const covered = new Set()
  for (const a of collections) {
    for (const code of a.countries) {
      assert.ok(code === '*' || /^[A-Z]{2}$/.test(code), a.publisher)
      assert.ok(!covered.has(code), 'Multiple archives assigned to ' + code)
      covered.add(code)
    }
    const [country] = a.countries
    assert.ok(country, a.publisher)
    const name = 'L’Île & Co #5'
    const hit = archiveSearch({ towns: [{ name, country }] })
    assert.equal(new URL(hit.url).origin, new URL(a.url).origin)
    assert.ok(hit.url.includes(encodeURIComponent(hit.query)))
    assert.equal(hit.query, name + ' ' + a.terms)
    assert.equal(new URL(hit.url).hash, '')
    assert.ok(hit.publisher && hit.hint)
  }
})

test('filters, cursors and cell selections cannot acquire unfiltered leads', {
  skip: !['World.sqlite', 'Atlas.sqlite', 'edition.sqlite'].every((f) => existsSync(f)) && 'Requires full editions',
}, async () => {
  await withAtlas(async (call) => {
    const path = '/api/atlas?' + scope(load('locations')[0])
    const base = await call(path)
    assert.ok(base.discovery.coastal.mapped.source)
    for (const suffix of ['&after=1', '&from=1850', '&type=absent', '&source=wiki']) {
      const filtered = await call(path + suffix)
      assert.equal(filtered.discovery.coastal, undefined)
    }
    assert.equal((await call(path + '&cells=0')).discovery, undefined)
    const ocean = await call('/api/atlas?lat=0&lon=-140&radiusKm=250')
    assert.equal(ocean.totalRecords, 0)
    assert.equal(ocean.discovery.coastal.wider, undefined)
    assert.equal(ocean.discovery.coastal.archive, undefined)
    assert.equal(ocean.discovery.coastal.otherTown, undefined)
  })
})
