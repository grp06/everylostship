// Offline integration check against the exact document library and catalog assets.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { openIndex } from '../documents/local.js'
import { fromLibrary, keyBySlug } from '../../worker/campaign-index.js'
import { historyFor } from '../../worker/histories/store.js'

const rows = JSON.parse(readFileSync('public/histories/index.json'))
const wanted = new Set(rows.map(r => r[0]))
const db = new DatabaseSync('edition.sqlite', {readOnly: true})
const library = openIndex('index.sqlite')
const assets = new Map()
const ctx = {
  check(value, message) { assert(value, message) },
  env: {
    DOCUMENT_INDEX: library.binding,
    localHistory(path) {
      if (!assets.has(path)) assets.set(path, JSON.parse(readFileSync('public' + path)))
      return assets.get(path)
    },
  },
}
let dated = 0, tasks = 0
for (const { payload } of db.prepare("SELECT payload FROM blocks WHERE hi>='s|' AND hi<'s}'").iterate()) {
  for (const [slug, , , , , , detail] of JSON.parse(payload)) {
    if (!wanted.has(slug)) continue
    const history = await historyFor(ctx.env, slug)
    assert(detail.sources.some(s => s.id === 'ukho' && s.name === history.name &&
      (s.date || '') === history.date), slug)
    wanted.delete(slug)
  }
}
assert.equal(wanted.size, 0)
for (const [slug, name, date, region, ids] of rows) {
  const h = await historyFor(ctx.env, slug)
  assert.deepEqual([h.name, h.date, h.region, h.tasks.map(t => t.id)], [name, date, region, ids])
  assert.equal(!!date, !!ids.length)
  if (!date) continue
  const ship = await fromLibrary(ctx, await keyBySlug(ctx, slug))
  assert.deepEqual([ship.slug, ship.vessel, ship.year], [slug, name, +date.slice(0,4)])
  dated++
  tasks += ids.length
}
console.log(rows.length, 'UKHO matches,', dated, 'dated campaign subjects,', tasks, 'assignments')
db.close()
library.db.close()
