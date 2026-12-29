// Compile the reviewed reading list. No network calls or benchmark inputs.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const ports = JSON.parse(readFileSync('research/coastal/ports.json'))
const matches = JSON.parse(readFileSync('research/coastal/matches.json'))
const sources = 'research/coastal/sources/'
const rows = readdirSync(sources).sort().flatMap((f) => JSON.parse(readFileSync(sources + f)))
const db = new DatabaseSync(process.env.WORLD_FILE || 'World.sqlite', { readOnly: true })
const lookup = db.prepare('SELECT name,country FROM gazetteer WHERE kind=\'city\' AND id=?')
const index = {}
for (const { place, vessel, year, title, summary, url, publisher, scope, evidence } of rows) {
  const port = ports[place]
  assert(port && typeof port === 'object', place)
  const placeInfo = lookup.get(port.id)
  assert.equal(placeInfo?.name, port.town, place)
  assert.equal(placeInfo.country, port.country, place)
  assert.ok(['local', 'region'].includes(scope), place)
  assert.ok(Number.isInteger(year) && year > 0 && year <= 2026, place)
  for (const s of [vessel, title, summary, publisher, evidence])
    assert.ok(typeof s === 'string' && s.trim() && !/[<>\u0000-\u001f]/.test(s), place)
  assert.ok(title.endsWith('?') && summary.length < 280, place)
  const link = new URL(url)
  assert.ok(link.protocol === 'https:' && !link.password && !link.username && !link.port, place)
  const key = port.id
  // Editorial links use ports, never accident positions. A route, landing
  // or rescue story can be relevant even if the incident was far away.
  const item = { place, vessel, year, title, summary, url, publisher, scope }
  if (matches[url]) {
    assert.match(matches[url].slug, /^[a-z0-9-]{1,100}$/)
    item.href = '/wrecks/' + matches[url].slug
  }
  const entry = (index[key] ??= { town: port.town, country: port.country, readings: [] })
  entry.readings.push(item)
}
db.close()
assert.deepEqual(Object.keys(ports).sort(), [...new Set(rows.map((r) => r.place))].sort())
// A map connection requires a specific catalog page. A duplicate name
// cannot select a question for a different record.
const atlas = new DatabaseSync(process.env.ATLAS_FILE || 'Atlas.sqlite', { readOnly: true })
const find = atlas.prepare('SELECT name,year FROM atlas WHERE slug=?')
const questions = {}
const links = JSON.parse(readFileSync('research/coastal/report-sources.json'))
for (const [slug, { question, summary, publisher, url, evidence, also, credit }] of Object.entries(links)) {
  const ship = find.get(slug)
  assert.ok(ship && ship.name && ship.year && question.endsWith('?') && evidence.trim(), slug)
  assert.ok(new URL(url).protocol === 'https:' && summary.length < 300 && publisher, slug)
  if (also) assert.ok(new URL(also).protocol === 'https:' && credit, slug)
  questions[slug] = { question, summary, publisher, url, ...(also ? { also, credit } : {}) }
}
atlas.close()
const output = 'worker/coastal-sources.json'
const body = JSON.stringify({ ports: index, questions }, null, 2) + '\n'
if (process.argv.includes('--write')) writeFileSync(output, body)
else assert.equal(readFileSync(output, 'utf8'), body, 'Source list changed. Review and rebuild with --write.')
console.log(rows.length, 'readings linked to', Object.keys(index).length, 'gazetteer towns')
