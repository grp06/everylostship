import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chartBuilder } from '../ops/charts.mjs'
import { S, indexCoast, regionFor } from '../public/atlas/coast.js'

function view(lon, lat) {
  const center = { x: lon / 360 + 0.5, y: 0.5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI) }
  return { center, w: 1600, h: 1200, z: 9 }
}

test('Chart selection wraps, and uses the world for views too wide for one extract', () => {
  const area = view(-82.92, 27.69)
  assert.equal(regionFor(area), regionFor(view(360 - 82.92, 27.69)))
  assert.equal(regionFor({ ...area, z: 4 }), null)
  assert.equal(regionFor({ ...area, w: 20000 }), null)
})

// Compare all shoreline intersections across a scan line and the land/water
// parity at its left edge. A missing continental ring can flip the entire fill.
function scan({ xs, ys, rings, groups }, x, y) {
  const result = []
  let land = false
  for (let j = 0; j < rings.length; j += 6) {
    if (y < rings[j + 1] || y > rings[j + 3]) continue
    const start = rings[j + 4] ? groups[rings[j + 4] - 1] : 0
    const end = groups[rings[j + 5] - 1]
    for (let a = end - 1, b = start; b < end; a = b++) {
      if ((ys[a] > y) === (ys[b] > y)) continue
      const cross = xs[a] + (xs[b] - xs[a]) * (y - ys[a]) / (ys[b] - ys[a])
      if (cross < x - 25000) land = !land
      else if (cross <= x + 25000) result.push(cross)
    }
  }
  return { land, result }
}

test('Local charts preserve shoreline detail, land fill and labels without a world download', () => {
  const world = indexCoast(gunzipSync(readFileSync('public/atlas/coast.bin.gz')))
  const build = chartBuilder()
  for (const [lon, lat, name] of [
    [-82.92, 27.69, 'Tampa'],
    [25.14, 36.968, 'Náxos'],
    [6.963, 62.135, 'Oslo'],
    [179.99, -16.8, 'Suva'],
  ]) {
    const area = view(lon, lat)
    const id = regionFor(area)
    assert.notEqual(id, null)
    const data = build(id)
    assert(data.length < 700_000)
    const raw = gunzipSync(data)
    const line = raw.indexOf(10)
    assert(JSON.parse(raw.subarray(0, line)).some((row) => row[0] === name), name)
    const local = indexCoast(raw.subarray(line + 1))
    for (const dy of [-12000, 0, 12000]) {
      const x = area.center.x * S, y = area.center.y * S + dy
      assert.deepEqual(scan(local, x, y), scan(world, x, y))
      if (lon > 179) assert.deepEqual(scan(local, 0, y), scan(world, 0, y))
    }
  }
})
