import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { database } from './local.js'
import { fromBlank, scope, voyage, resolve } from './discovery-flow.js'
import { client } from './coast-flow.js'
import worker from '../worker/index.js'
import { contains } from '../worker/world.js'
const DB = database(),
  CATALOG = database()
const db = CATALOG.db
for (const [name, file] of Object.entries({
  world: process.env.WORLD_FILE || 'World.sqlite',
  atlasdb: process.env.ATLAS_FILE || 'Atlas.sqlite',
  pages: process.env.CATALOG_FILE || 'edition.sqlite',
}))
  db.prepare('ATTACH DATABASE ? AS ' + name).run(file)
const env = { DB, CATALOG, WORLD_INDEX: true, PACKED: true, AUTH_MODE: 'legacy-test' }
const call = client((url, init) => worker.fetch(new Request(url, init), env))
const meta = await call('/api/atlas/world-index')
assert.deepEqual(meta, JSON.parse(readFileSync('public/data/world/index.json')))
assert.equal(db.prepare('PRAGMA world.quick_check').get().quick_check, 'ok')
const copy = database()
copy.db.exec(gunzipSync(readFileSync(process.env.WORLD_SQL || 'World.sql.gz')).toString())
for (const table of ['gazetteer', 'gazetteer_terms', 'waters', 'chart_cells', 'world_info']) {
  const hash = (d) =>
    createHash('sha256')
      .update(JSON.stringify(d.prepare('SELECT * FROM ' + table + ' ORDER BY 1,2').all()))
      .digest('hex')
  assert.equal(hash(db), hash(copy.db))
}
copy.db.close()
assert.equal(db.prepare("SELECT COUNT(*) n FROM gazetteer WHERE kind='city'").get().n, meta.cities)
assert.equal(
  db.prepare('SELECT count(*) n FROM gazetteer WHERE id NOT IN (SELECT place FROM gazetteer_terms)').get().n,
  0,
)
for (const row of db
  .prepare('SELECT g.name,w.rings,g.lat,g.lon FROM gazetteer g JOIN waters w ON w.place=g.id')
  .iterate()) {
  assert.ok(contains(JSON.parse(row.rings), row.lat, row.lon), row.name)
}
for (const band of meta.charts.bands) {
  const raw = readFileSync('public' + band.file)
  assert.equal(createHash('sha256').update(raw).digest('hex'), band.sha256)
  const counts = JSON.parse(raw).cells
  assert.deepEqual(
    db
      .prepare('SELECT y,x,n FROM chart_cells WHERE band=? ORDER BY y,x')
      .all(band.band)
      .map((x) => [x.y, x.x, x.n]),
    counts,
  )
  assert.equal(
    counts.reduce((n, x) => n + x[2], 0),
    band.features,
  )
}
const navigate = async (q) => {
  const place = (await call('/api/atlas/places?q=' + encodeURIComponent(q))).places[0]
  assert.ok(place, q)
  const map = await call(place.atlas)
  console.log('Search:', q, place.name, place.country, map.totalRecords, map.geography.charts.totals)
  return map
}
const cocoa = await navigate('Cocoa Beach, FL')
assert.deepEqual(cocoa.geography.charts.totals, {
  approach: 35,
  coastal: 14,
  general: 4,
  harbour: 55,
  overview: 6,
})
assert.equal(cocoa.totalRecords, 5)
for (const q of [
  'Lisbon, PT',
  'Vũng Tàu',
  'Sao Paulo, BR',
  'Okinawa',
  'South Pacific Ocean',
  'Apia, WS',
  'Dover, GB',
  'Cape Town',
])
  await navigate(q)
const high = await call('/api/atlas?lat=-48.876&lon=-123.393&radiusKm=15')
assert.equal(high.totalRecords, 0)
assert.equal(high.geography.waters[0].name, 'South Pacific Ocean')
const coastal = await call('/api/atlas?lat=24.7&lon=118.4&radiusKm=10')
assert.ok(coastal.geography.nearbyContextOnly.length > 0)
const owners = await Promise.all(
  [1, 2, 3].map(async () => {
    const key = (await call('/api/join', null, {}, 201)).key
    return (path, b, status) => call(path, key, b, status)
  }),
)
const docs = new Map()
const original = globalThis.fetch
try {
  globalThis.fetch = async (url) => {
    assert.ok(docs.has(String(url)))
    return new Response(docs.get(String(url)))
  }
  const { first } = await fromBlank(call, owners, docs)
  assert.equal((await call(resolve + first.id)).readings.length, 3)
  const area = await voyage(call, owners[1], { scope: high.scope })
  assert.ok(area.task.anchors.some((x) => x.name === 'South Pacific Ocean'))
  const remote = await voyage(call, owners[2], { scope: coastal.scope })
  assert.ok(remote.task.anchors.every((x) => x.role === 'context'))
  const records = await call('/api/atlas?lat=' + scope.lat + '&lon=' + scope.lon + '&radiusKm=10')
  assert.equal(records.totalRecords, 0)
  assert.equal(records.discovery.nearby[0].observations, 2)
  assert.deepEqual(DB.db.prepare('PRAGMA foreign_key_check').all(), [])
} finally {
  globalThis.fetch = original
  DB.db.close()
  db.close()
}
console.log(
  'PASS full edition, world import and all chart cells, geographic searches, Apia empty-cell collaboration, Pacific and context-only assignments.',
)
