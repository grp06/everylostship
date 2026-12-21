// Verify the full catalog edition and spatial sidecar, not small test fixtures.
import { database } from './local.js'
import worker from '../worker/index.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { client } from './coast-flow.js'
const DB = database(),
  CATALOG = database()
const map = process.env.ATLAS_FILE || 'Atlas.sqlite'
const file = process.env.CATALOG_FILE || 'edition.sqlite'
const sql = process.env.ATLAS_SQL || 'Atlas.sql.gz'
const db = CATALOG.db
db.prepare('ATTACH DATABASE ? AS library').run(file)
db.prepare('ATTACH DATABASE ? AS spatial').run(map)
const env = { DB, CATALOG, PACKED: true, AUTH_MODE: 'legacy-test' }
const call = client((url, init) => worker.fetch(new Request(url, init), env))
const info = await call('/api/atlas/coverage')
assert.deepEqual(info, JSON.parse(readFileSync('public/data/atlas/index.json', 'utf8')))
assert.equal(db.prepare('PRAGMA library.quick_check').get().quick_check, 'ok')
assert.equal(db.prepare('PRAGMA spatial.quick_check').get().quick_check, 'ok')
const copy = database()
copy.db.exec(gunzipSync(readFileSync(sql)).toString())
assert.equal(copy.db.prepare('SELECT count(*) n FROM atlas').get().n, info.mappedRecords)
assert.equal(copy.db.prepare('SELECT count(distinct slug) n FROM atlas').get().n, info.mappedPages)
copy.db.close()
const pages = new Set(
  db
    .prepare('SELECT DISTINCT slug FROM atlas')
    .all()
    .map((x) => x.slug),
)
let total = 0
for (const { payload } of db.prepare("SELECT payload FROM blocks WHERE hi>='s|' AND hi<'s}'").iterate()) {
  for (const [slug, , , , , , detail] of JSON.parse(payload)) {
    if (!detail.redirect) {
      total++
      pages.delete(slug)
    }
  }
}
assert.equal(total, info.pages)
assert.equal(pages.size, 0)
const global = await call('/api/atlas/world')
assert.equal(
  global.cells.reduce((sum, x) => sum + x.records, 0),
  info.mappedRecords,
)
for (const radiusKm of [10, 25, 50, 100]) {
  const area = await call('/api/atlas?place=cocoa-beach&radiusKm=' + radiusKm)
  console.log(
    radiusKm + ' km',
    area.totalRecords,
    'records',
    area.questions.length,
    'questions',
    area.records.slice(0, 6).map((x) => x.name),
  )
  if (radiusKm === 25) {
    assert.ok(area.totalRecords)
    for (const row of area.records) {
      await call(row.detail)
      await call(row.case)
    }
    const user = (await call('/api/join', null, {}, 201)).key
    const session = await call(
      '/api/start',
      user,
      { minutes: 15, ship: area.records[0].ship, scope: area.scope },
      201,
    )
    const brief = await call('/api/next', session.key, {})
    assert.deepEqual(brief.scope, area.scope)
    assert.equal(brief.ship, area.records[0].ship)
    await call(area.questions[0].book)
  }
}
let next,
  records = 0,
  expected
do {
  const r = await call('/api/atlas?lat=50&lon=-1&radiusKm=100' + (next ? '&after=' + next : ''))
  next = r.next
  if (expected === undefined) expected = r.totalRecords
  records += r.records.length
} while (next)
assert.ok(records > 50)
assert.equal(records, expected)
console.log(
  'PASS',
  total,
  'catalog pages, all mapped links, SQL import, global counts, local book, catalog assignment,',
  records,
  'paginated records',
)
db.close()
DB.db.close()
