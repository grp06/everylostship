import assert from 'node:assert/strict'
import { test } from 'node:test'
import samples from '../worker/coastal-expansion.json' with { type: 'json' }
import shores from '../worker/coastal-shores.json' with { type: 'json' }
import { widerExample } from '../worker/coastal-wider.js'
import { borderingWater } from '../worker/coastal-regions.js'
import { coastalDiscovery } from '../worker/coastal.js'
import { nearest } from '../worker/coastal-spatial.js'

test('a wider example belongs to a supplied square and exposes only the public reading', () => {
  const cell = ([key]) => ({ y: Math.floor(key / 1440), x: key % 1440 })
  const byAge = samples.rows.filter((r) => r[2]).sort((a, b) => a[2] - b[2])
  const first = byAge[0]
  const last = byAge.at(-1)
  const expected = { name: first[1], year: first[2], href: '/wrecks/' + first[3] }
  assert.deepEqual(widerExample([cell(first)]), expected)
  assert.deepEqual(widerExample([cell(last), cell(first)]), expected)
  assert.deepEqual(widerExample([cell(first), cell(last)]), expected)
  assert.equal(widerExample([]), undefined)
  const keys = new Set(samples.rows.map(([key]) => key))
  assert.equal(keys.size, samples.rows.length)
  const neighbor = samples.rows.find(([key]) => !keys.has(key + 1) && key % 1440 !== 1439)
  assert.equal(widerExample([cell([neighbor[0] + 1])]), undefined)
  const place = { towns: [], waters: [] }
  const scope = { lat: 0, lon: 0, radiusKm: 10 }
  const wider = { radiusKm: 20, reports: 2 }
  assert.equal(coastalDiscovery(place, null, wider, scope, expected).outside, expected)
  assert.equal(coastalDiscovery(place, null, null, scope, expected).outside, undefined)
  assert.equal(coastalDiscovery(place, { slug: 'example' }, wider, scope, expected).outside, undefined)
})

test('shore context requires a measured boundary vertex with an explicit wider-water warning', () => {
  const [lat, lon, id] = shores.rows[0]
  const lead = borderingWater({ lat, lon, radiusKm: 1 })
  assert.equal(lead.role, 'water')
  assert.equal(lead.area, shores.labels[id])
  assert.match(lead.basis, /boundary.*wider waters.*outside/)
  assert.equal(borderingWater({ lat: 0, lon: 0, radiusKm: 1 }), undefined)
  assert.equal(borderingWater({ lat: lat - 1, lon, radiusKm: 1 }), undefined)
  for (const field of ['cell', 'lon', 'lat', 'km', 'position']) assert.ok(!(field in lead))
})

test('radius lookup includes both sides of the date line but never the bounding box corners', () => {
  const index = [[-0.2, 179.85], [0, 179.91], [0.2, 179.85]]
  const circle = { lat: 0, lon: -179.99, radiusKm: 25 }
  assert.equal(nearest(index, circle).row, index[1])
  assert.equal(nearest(index, circle, (row) => row !== index[1]), undefined)
  assert.equal(nearest(index, { ...circle, radiusKm: 10 }), undefined)
})
