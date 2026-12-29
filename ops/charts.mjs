// Build small, self-contained extracts of the public atlas at release time.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { S, grid, margin, indexCoast } from '../public/atlas/coast.js'

export function chartBuilder() {
  const read = (name) => gunzipSync(readFileSync('public/atlas/' + name + '.gz'))
  const { xs, ys, rings, groups } = indexCoast(read('coast.bin'))
  const places = JSON.parse(read('places')).map((town) => {
    const lat = town[4] * Math.PI / 180
    return { town, x: town[3] / 360 + 0.5, y: 0.5 - Math.asinh(Math.tan(lat)) / (2 * Math.PI) }
  })

  return function build(id) {
    const col = id % grid, row = Math.floor(id / grid)
    const left = (col - margin) * S / grid, right = (col + 1 + margin) * S / grid
    const top = (row - margin) * S / grid, bottom = (row + 1 + margin) * S / grid
    // A run entirely on one side of the extract can be replaced by a chord.
    // At the date line the excluded interval is in the middle of the world.
    function outside(box, i) {
      if (box[i + 3] < top) return 1
      if (box[i + 1] > bottom) return 2
      if (box[i + 2] < left && box[i] > right - S) return 3
      if (box[i] > right && box[i + 2] < left + S) return 4
      return 0
    }
    const bytes = []
    function put(value) {
      let n = (value << 1) ^ (value >> 31)
      while (n >= 128) {
        bytes.push((n & 127) | 128)
        n >>>= 7
      }
      bytes.push(n)
    }
    for (let j = 0; j < rings.length; j += 6) {
      if (outside(rings, j)) continue
      const runs = []
      let count = 0
      // Keep the first and last group of every offscreen run. Removing
      // whole interior groups preserves winding and 64-point alignment.
      const start = rings[j + 4], end = rings[j + 5]
      for (let i = start; i < end; i += 5) {
        const side = outside(groups, i)
        if (side && i > start && i + 5 < end &&
            outside(groups, i - 5) === side && outside(groups, i + 5) === side) continue
        const first = i ? groups[i - 1] : 0
        runs.push(first, groups[i + 4])
        count += groups[i + 4] - first
      }
      put(count)
      let x = 0, y = 0
      for (let i = 0; i < runs.length; i += 2) {
        for (let k = runs[i]; k < runs[i + 1]; k++) {
          put(xs[k] - x)
          put(ys[k] - y)
          x = xs[k]
          y = ys[k]
        }
      }
    }
    // Include nearby cities whose decoration radius can overlap the edge.
    const labels = places.filter(({ x, y, town }) => {
      const pad = town[5] >= 280000 ? 0.005 : 0
      return y >= top / S - pad && y <= bottom / S + pad &&
        x >= left / S - pad && x <= right / S + pad
    }).map(({ town }) => town)
    // One request per viewport. A JSON line precedes the original binary format.
    return gzipSync(Buffer.concat([Buffer.from(JSON.stringify(labels) + '\n'), Buffer.from(bytes)]))
  }
}

export function prepareCharts(dest, used, hash) {
  const build = chartBuilder()
  mkdirSync(dest + 'atlas/charts', { recursive: true })
  for (let i = 0; i < grid * grid; i++) {
    const name = 'atlas/charts/' + i + '.gz'
    if (used.has(name)) throw Error('Duplicate chart ' + name)
    used.add(name)
    const data = build(i)
    writeFileSync(dest + name, data)
    hash.update(name).update(data)
  }
}
