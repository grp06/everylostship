// Offline only. Keep every eligible observation within 300 km of any
// published shoreline vertex, including islands and the date line. Two
// points this close have a chord no longer than 300 km, so their Cartesian
// 300 km cubes differ by at most one on each axis. Extra points are fine.
// This filter reduces bundle size. It never changes the reported position.
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { indexCoast, S } from '../../public/atlas/coast.js'

const { xs, ys } = indexCoast(gunzipSync(readFileSync('public/atlas/coast.bin.gz')))
function cube(lat, lon) {
  const radius = 6371.0088 / 300
  const r = radius * Math.cos(lat)
  return Math.floor(r * Math.cos(lon)) * 10000 + Math.floor(r * Math.sin(lon)) * 100 + Math.floor(radius * Math.sin(lat))
}

const land = new Set()
for (let i = 0; i < xs.length; i++) {
  const lat = Math.atan(Math.sinh((0.5 - ys[i] / S) * 2 * Math.PI))
  land.add(cube(lat, (xs[i] / S - 0.5) * 2 * Math.PI))
}
const near = new Set()
for (const key of land)
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) near.add(key + x * 10000 + y * 100 + z)

const observations = JSON.parse(readFileSync(0, 'utf8'))
const rad = Math.PI / 180
console.log(JSON.stringify(observations.filter(([lat, lon]) => near.has(cube(lat * rad, lon * rad)))))
