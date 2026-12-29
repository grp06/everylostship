// Index town centers, not incidents. Zooming to a nearby port is a different
// search. Never use these coordinates for report counts or markers.
// GeoNames, CC BY 4.0. See the edition in public/data/world/index.json.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import mentions from '../../worker/coastal-mentions.json' with { type: 'json' }
import sources from '../../worker/coastal-sources.json' with { type: 'json' }
import regions from '../../worker/coastal-regions.json' with { type: 'json' }

const db = new DatabaseSync(process.env.WORLD_FILE || 'World.sqlite', { readOnly: true })
const lookup = db.prepare("SELECT name,country,lat,lon FROM gazetteer WHERE kind='city' AND id=?")
const countries = {}
const towns = new Map([
  ...Object.entries(mentions).filter(([, r]) => r.role === 'account'),
  ...Object.entries(regions.towns).map(([id, r]) => [id, { town: r.place, country: r.country }]),
  ...Object.entries(sources.ports),
])
for (const [id, { town, country }] of towns) {
  const row = lookup.get(id)
  assert.equal(row?.name, town, id)
  assert.equal(row.country, country, id)
  const group = countries[country] ??= []
  group.push([id, row.lat, row.lon])
}
db.close()
const file = 'worker/coastal-neighbors.json'
const text = JSON.stringify(countries) + '\n'
if (process.argv.includes('--write')) writeFileSync(file, text)
else assert.equal(readFileSync(file, 'utf8'), text)
console.log(towns.size, 'towns with an account or port reference')
