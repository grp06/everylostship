import assert from 'node:assert/strict'
import { test } from 'node:test'
import lights from '../worker/tail-lights.json' with { type: 'json' }
import { lightLead } from '../worker/tail-lights.js'

test('the lighthouse index is compact, latitude sorted, named and traceable', () => {
  assert.equal(lights.length, 7862)
  assert.equal(lights.filter((row) => row[4]).length, 5335)
  assert.ok(Buffer.byteLength(JSON.stringify(lights)) < 760_000)
  const ids = new Set()
  let previous = -90
  for (const row of lights) {
    const [lat, lon, id, name, year] = row
    assert.ok(lat >= previous && lat <= 90 && Math.abs(lon) <= 180)
    previous = lat
    assert.ok(Number.isSafeInteger(id) && id > 0 && !ids.has(id))
    ids.add(id)
    assert.ok(name.trim() && !/^Q\d+$/.test(name))
    assert.ok(row.length === 4 || (row.length === 5 && Number.isInteger(year) && year >= 1600 && year <= 2026))
  }
})

test('the nearest survey record is a dated navigation lead only inside the circle', () => {
  const [lat, lon, id, name, year] = lights.find((row) => row[3] === 'Great Isaac Lighthouse')
  const center = { lat: lat + 0.06, lon }
  assert.equal(lightLead({ ...center, radiusKm: 6 }), undefined)
  const lead = lightLead({ ...center, radiusKm: 7 })
  assert.equal(lead.kind, 'light')
  assert.equal(lead.name, name)
  assert.equal(lead.year, year)
  assert.ok(lead.km > 6.6 && lead.km < 6.7)
  assert.match(lead.summary, /about 7 km.*1851.*earlier light/)
  assert.match(lead.question, /logs.*1851\?/)
  assert.equal(lead.publisher, 'Wikidata')
  assert.equal(lead.url, 'https://www.wikidata.org/wiki/Q' + id)
  assert.ok(lead.title.includes(name))
  assert.doesNotMatch(lead.summary, /active|built|wreck|sank/i)
  for (const field of ['cell', 'slug', 'lat', 'lon', 'position', 'href']) assert.ok(!(field in lead))
})

test('several inception years or an imprecise ancient date yield a lead without a year', () => {
  for (const name of ['Detroit River Light', 'Hook Lighthouse']) {
    const [lat, lon] = lights.find((row) => row[3] === name)
    const lead = lightLead({ lat, lon, radiusKm: 1 })
    assert.equal(lead.name, name)
    assert.equal(lead.km, 0)
    assert.ok(!('year' in lead))
    assert.match(lead.summary, /within 1 km/)
    assert.doesNotMatch(lead.summary + lead.question, /\d{3,}/)
    assert.match(lead.question, /chart.*logs/)
  }
})

test('a nearby light across the antimeridian stays discoverable', () => {
  const [lat, lon, id] = lights.find((row) => row[3] === 'Cape Undu Lighthouse')
  const lead = lightLead({ lat, lon: 179.99, radiusKm: 7 })
  assert.ok(lon < -179.9 && lead.km > 5 && lead.km < 7)
  assert.equal(lead.url, 'https://www.wikidata.org/wiki/Q' + id)
})
