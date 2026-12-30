import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import links from '../worker/coastal-water-links.json' with { type: 'json' }
import mentions from '../worker/coastal-mentions.json' with { type: 'json' }
import regions from '../worker/coastal-regions.json' with { type: 'json' }
import pins from '../research/geography/manifests/lists.json' with { type: 'json' }
import { buildWaterLinks, isIncident } from '../research/coastal/water-links.mjs'

test('a named water in a voyage, later rescue or uncertain reading is insufficient', () => {
  const clause = 'sank in the'
  assert.ok(isIncident('The cargo ship sank in the', clause))
  assert.ok(isIncident('The scow sank in bad weather in', 'sank in bad weather in'))
  assert.ok(isIncident('The tanker struck rocks at Bonet Island,', 'struck rocks at Bonet Island,'))
  for (const before of [
    'The ship sailed from', 'The ship was bound for', 'The ship was on a voyage to',
    'The ship was lost on passage in the', 'The crew were rescued in the',
    'The ship was refloated in the', 'The ship was repaired in the', 'The ship was sailing in the',
    'The ship left port and possibly sank in the', 'She was towed in after she sank in the',
    'She sailed to the port. Another vessel sank in the', 'She sank in a collision with the',
  ]) {
    assert.equal(isIncident(before, clause), false, before)
    assert.equal(isIncident(before, before), false, before)
  }
})

const rows = Object.entries(links)

test('one regional reading per named water, never a voyage-only or ocean-wide fallback', () => {
  const approved = new Map(Object.entries(pins).filter(([, p]) => p.sha256).map(([url, p]) =>
    [String(p.revision), decodeURIComponent(url.split('/').pop()).replaceAll('_', ' ')]))
  const used = new Set([
    ...Object.values(regions.towns), ...Object.values(regions.seas), ...regions.archives, ...Object.values(mentions),
  ].map((row) => row.slug))
  const fields = Object.keys(Object.values(regions.seas)[0]).sort()
  assert.ok(links['Lake Pontchartrain'] && links['Barents Sea'] && links['Davao Gulf'])
  for (const [area, r] of rows) {
    assert.ok(!Object.hasOwn(regions.seas, area) && !/\bOcean\b/.test(area))
    assert.deepEqual(Object.keys(r).sort(), fields)
    assert.ok(!used.has(r.slug), r.slug)
    used.add(r.slug)
    assert.match(r.slug, /^[a-z0-9-]{1,100}$/)
    const [day, month, year] = r.date.split(' ')
    const revision = new URL(r.url).searchParams.get('oldid')
    assert.equal(approved.get(revision), r.title)
    assert.equal(r.url, 'https://en.wikipedia.org/w/index.php?oldid=' + revision + '#' + day + '_' + month)
    assert.equal(Number(year), r.year)
    assert.ok(r.candidate == null || (Number.isInteger(r.candidate) && r.candidate > 0))
  }
})

const editions = ['World.sqlite', 'Atlas.sqlite', 'edition.sqlite']
test('each exact atlas label resolves uniquely and the public ship has a single list source and no marker', {
  skip: editions.every((f) => existsSync(f)) ? false : 'Requires the local public editions',
}, async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { record } = await import('../worker/library.js')
  const [world, atlas, edition] = editions.map((file) => new DatabaseSync(file, { readOnly: true }))
  const env = { PACKED: true, CATALOG: {
    prepare: (sql) => ({ bind: (...args) => ({ first: () => edition.prepare(sql).get(...args) }) }),
  } }
  try {
    const water = world.prepare('SELECT kind FROM waters JOIN gazetteer ON place=id WHERE name=?')
    const hit = atlas.prepare('SELECT 1 FROM atlas WHERE slug=?')
    for (const [area, row] of rows) {
      const [kind, ...rest] = water.all(area)
      assert.ok(kind && kind.kind !== 'ocean' && !rest.length, area)
      assert.equal(hit.get(row.slug), undefined)
      const entry = await record(env, row.slug)
      assert.equal(entry.name, row.name)
      assert.equal(entry.year, row.year)
      const sources = JSON.parse(entry.detail).sources
      assert.equal(sources.length, 1)
      assert.equal(sources[0].id, 'wiki')
      assert.equal(sources[0].date, new Date(row.date + ' UTC').toISOString().slice(0, 10))
    }
  } finally {
    for (const db of [world, atlas, edition]) db.close()
  }
})

test('each dated entry has a unique reviewed water reference in the frozen revision', {
  skip: process.env.GEO_LISTS ? false : 'Set GEO_LISTS to the pinned Wikipedia list cache',
}, () => {
  assert.deepEqual(buildWaterLinks(process.env.GEO_LISTS), links)
})
