// Replay real first-page atlas responses from the previous discovery release
// and this checkout. Keep navigation, regional history and outside reports
// separate so a wider radius or a generic archive query cannot inflate coverage.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { withAtlas } from './local.mjs'
import { overlaps } from '../../worker/geometry.js'

const previous = process.env.COASTAL_BASE
assert.ok(previous, 'Set COASTAL_BASE to a clean checkout of the prior discovery release.')
const { withAtlas: earlierAtlas } = await import(pathToFileURL(resolve(previous, 'research/coastal/local.mjs')))
const read = (key) => JSON.parse(readFileSync('research/coastal/' + key + '.json'))
const results = {}
const atlas = new DatabaseSync(process.env.ATLAS_FILE || 'Atlas.sqlite', { readOnly: true })
const location = atlas.prepare('SELECT y,x FROM atlas WHERE slug=?')
const evidence = (d) => Boolean(d.account || d.mapped || d.readings.length || d.regional.length || d.navigation?.length)
const withoutDiscovery = ({ discovery: { coastal, ...rest }, ...data }) => ({ ...data, discovery: rest })

await earlierAtlas((before) => withAtlas(async (after) => {
  const visited = new Set()
  for (const group of ['locations', 'holdout', 'validation', 'fresh', 'empty', 'small']) {
    const points = read(group)
    assert.equal(points.length, 100)
    const rows = []
    for (const point of points) {
      const { name, lat, lon, radiusKm } = point
      const path = (radiusKm) => '/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm })
      const id = [lat, lon].join(',')
      assert.ok(!visited.has(id), name)
      visited.add(id)
      const a = await before(path(radiusKm))
      const b = await after(path(radiusKm))
      assert.deepEqual(withoutDiscovery(b), withoutDiscovery(a), name)
      const prior = a.discovery.coastal
      const next = b.discovery.coastal
      assert.equal(prior.navigation, undefined, 'Use the pre-enrichment baseline.')
      for (const field of ['mapped', 'wider', 'readings'])
        assert.deepEqual(next[field] ?? null, prior[field] ?? null, name + ' ' + field)
      const { mapped, readings, regional, navigation, wider, outside } = next
      assert.equal(Boolean(mapped), !!a.totalRecords, name)
      if (group === 'empty') {
        assert.equal(evidence(prior), false, name)
        assert.equal(a.studies.length + a.questions.length, 0, name)
      }
      if (evidence(prior)) assert.ok(evidence(next), name)
      if (navigation.length) assert.ok(!mapped && !readings.length, name)
      for (const row of [...regional, ...navigation]) {
        assert.equal(new URL(row.url).protocol, 'https:', name)
        assert.ok(row.publisher && row.question.includes('?') && (row.basis || row.summary), name)
        if (row.slug) assert.equal((await after('/api/wrecks/' + row.slug)).slug, row.slug)
        if (row.km !== undefined) assert.ok(row.km >= 0 && row.km <= radiusKm, name)
      }
      if (wider) {
        assert.ok(!a.totalRecords && wider.radiusKm > radiusKm && wider.radiusKm <= 250)
        const larger = await after(path(wider.radiusKm))
        assert.equal(larger.totalRecords, wider.reports, name)
        if (outside) {
          assert.ok(!readings.length && !regional.length, name)
          assert.match(outside.href, /^\/wrecks\/[a-z0-9-]+$/)
          const record = await after('/api' + outside.href)
          assert.equal(record.name, outside.name)
          assert.equal(record.year ?? null, outside.year ?? null)
          assert.ok(record.sources.length)
          // A sampled record need not be on the expanded circle's first page.
          const [cell, ...others] = location.all(record.slug)
          assert.ok(cell && !others.length, name)
          assert.ok(overlaps({ lat, lon, radiusKm: wider.radiusKm }, cell.y, cell.x), name)
          assert.ok(!overlaps(point, cell.y, cell.x), name)
        }
      } else assert.equal(outside, undefined)
      rows.push({
        ...point, reports: b.totalRecords, before: evidence(prior), after: evidence(next),
        account: next.account, mapped, readings, regional, navigation, wider, outside, archive: next.archive,
        priorRoles: prior.regional.map((r) => r.role),
      })
    }
    const count = (filter) => rows.filter(filter).length
    const summary = {
      mapped: count((r) => r.reports), before: count((r) => r.before), after: count((r) => r.after),
      withLocalAccount: count((r) => r.account),
      withNavigation: count((r) => r.navigation.length),
      emptyWithIncidentMention: count((r) => !r.reports && r.regional.some((x) => x.role === 'account')),
      emptyWithVoyageMention: count((r) => !r.reports && !r.regional.some((x) => x.role === 'account') &&
        r.regional.some((x) => ['departure', 'destination'].includes(x.role))),
      withoutPortIndex: count((r) => r.account || r.mapped || r.readings.length || r.regional.length || r.navigation.some((n) => n.kind !== 'port')),
      emptyWithShipReference: count((r) => !r.reports && (r.account || r.readings.length || r.regional.length)),
      onlyWiderExample: count((r) => !r.after && r.outside),
      withWiderSearch: count((r) => !r.after && r.wider),
    }
    console.log(group, JSON.stringify(summary))
    results[group] = { summary, rows }
  }
}))
atlas.close()
assert.equal(results.fresh.summary.before, 81)
assert.equal(results.fresh.summary.mapped, 79)
assert.equal(results.empty.summary.before, 0)
assert.equal(results.fresh.summary.after, 100)
assert.equal(results.empty.summary.after, 100)
// The original six mentions included a namesake on another island.
assert.equal(results.empty.summary.emptyWithIncidentMention, 5)
assert.ok(results.empty.summary.withLocalAccount >= 86)
assert.ok(results.empty.summary.emptyWithShipReference >= 90)
assert.equal(results.empty.summary.withoutPortIndex, 100)
assert.equal(results.small.summary.before, 77)
assert.ok(results.small.summary.after >= 98)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(results))
