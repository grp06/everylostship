// Point sources are separate from the report grid. Search a latitude-sorted
// index, then use great-circle distance, including across the date line.
// Equal distances keep the builder's stable order. No outside radius fallback.
import { distance } from './geometry.js'

const radians = Math.PI / 180
export function nearest(index, { lat, lon, radiusKm }, accept) {
  const delta = radiusKm / 111
  let lo = 0
  let hi = index.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (index[mid][0] < lat - delta) lo = mid + 1
    else hi = mid
  }
  let best
  for (let i = lo; i < index.length && index[i][0] <= lat + delta; i++) {
    const row = index[i]
    const km = distance(lat * radians, row[0] * radians, (lon - row[1]) * radians)
    if (km > radiusKm || (best && km >= best.km) || (accept && !accept(row))) continue
    best = { row, km }
  }
  return best
}
