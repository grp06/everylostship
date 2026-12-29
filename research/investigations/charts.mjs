// Regional outlines, independent of the wreck catalog.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { S, indexCoast } from '../../public/atlas/coast.js'

// Centre longitude and latitude, then width in degrees of longitude.
const frames = {
  titanic: [-49, 45, 33],
  halifax: [-63.55, 44.61, 0.65],
  franklin: [-97, 71, 54],
  antarctic: [-108, -70, 265],
  trafalgar: [-6.6, 36.35, 4.8],
  nile: [30.15, 31.35, 2.9],
  jutland: [5.7, 56.48, 12],
  coronel: [-67, -48.3, 39],
  mataafa: [-89.5, 47.7, 8.8],
  huron: [-84, 45, 22],
  pedestal: [8.5, 37.3, 19],
  crete: [26.9, 33.6, 11.9],
  midway: [-170, 28, 39],
  savo: [159.9, -9.2, 6],
  tsushima: [129.5, 34.5, 9],
  java: [111, -6.8, 21],
  darwin: [130.83, -12.48, 1.35],
  wahine: [172, -41.7, 26],
  goodwin: [1.52, 51.24, 2.45],
  sable: [-60, 44.25, 9],
  gale: [-4, 53.4, 21],
  lakes: [-84, 45, 22],
  cyclone: [88.2, 21.6, 5.8],
  armada: [-8.8, 53.8, 9.8],
  whalers: [-163, 68.5, 45],
  samoa: [-172, -13.9, 5.9],
  scapa: [-3.1, 58.9, 3.3],
  pearl: [-157.9, 21.42, 1.6],
  dunkirk: [2.1, 51.1, 2.6],
  convoy: [41, 72.8, 63],
}
const { xs, ys, groups, rings } = indexCoast(gunzipSync(readFileSync('public/atlas/coast.bin.gz')))
const folder = 'public/investigations/maps'
mkdirSync(folder, { recursive: true })

function clip(pts, axis, limit, sign) {
  const out = []
  let prev = pts.at(-1)
  for (const point of pts) {
    const a = (prev[axis] - limit) * sign
    const b = (point[axis] - limit) * sign
    if (a < 0 !== b < 0) out.push(prev.map((p, i) => p + ((point[i] - p) * a) / (a - b)))
    if (b >= 0) out.push(point)
    prev = point
  }
  return out
}

for (const [id, [lon, lat, span]] of Object.entries(frames)) {
  const unit = (640 * 360) / (span * S)
  const top = S * (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) - 228 / unit
  const d = []
  for (const turn of [-1, 0, 1]) {
    const left = S * (0.5 + lon / 360 - turn) - 320 / unit
    for (let r = 0; r < rings.length; r += 6) {
      const x = rings[r],
        y = rings[r + 1],
        right = rings[r + 2],
        bottom = rings[r + 3]
      if (
        (right - left) * unit < -12 ||
        (bottom - top) * unit < -12 ||
        (x - left) * unit > 652 ||
        (y - top) * unit > 468 ||
        Math.max(right - x, bottom - y) * unit < 2
      )
        continue
      const start = rings[r + 4],
        end = groups[rings[r + 5] - 1]
      let pts = []
      for (let i = start ? groups[start - 1] : 0; i < end; i++) {
        const px = (xs[i] - left) * unit,
          py = (ys[i] - top) * unit
        const last = pts.at(-1)
        if (!last || Math.abs(px - last[0]) + Math.abs(py - last[1]) > 1.7) pts.push([px, py])
      }
      for (const [axis, limit, sign] of [
        [0, -12, 1],
        [0, 652, -1],
        [1, -12, 1],
        [1, 468, -1],
      ])
        pts = clip(pts, axis, limit, sign)
      if (pts.length >= 3) d.push('M' + pts.map((p) => p.map(Math.round).join(' ')).join(' ') + 'Z')
    }
  }
  writeFileSync(folder + '/' + id + '.svg', render(d.join('')) + '\n')
}

function render(d) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 456">
<defs>
 <pattern id="paper" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#f5edd9"/><path d="M-1 1l2 -2M0 5l5 -5M4 6l2 -2" stroke="#ae9a72" stroke-opacity=".34" stroke-width=".55"/></pattern>
 <pattern id="sea" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#cadfe0"/><path d="M4 15q3 2 6 0t6 0m9 21q3 2 6 0t6 0" stroke="#729fa0" stroke-opacity=".38" fill="none" stroke-width=".65"/></pattern>
 <pattern id="grid" width="80" height="76" patternUnits="userSpaceOnUse"><path d="M0 76V0H80" fill="none" stroke="#45667a" stroke-opacity=".4"/></pattern>
 <path id="shore" d="${d}" fill-rule="evenodd"/>
</defs>
<rect width="640" height="456" fill="url(#sea)"/>
<g stroke-linejoin="round" fill="none"><use href="#shore" stroke="#94bcbd" stroke-width="12"/><use href="#shore" stroke="#e6f0eb" stroke-width="9"/><use href="#shore" stroke="#85a9ae" stroke-width="6"/><use href="#shore" stroke="#b4ccca" stroke-width="4"/><use href="#shore" fill="url(#paper)" stroke="#46646b" stroke-width="1.3"/></g>
<rect width="640" height="456" fill="url(#grid)"/>
</svg>`
}
