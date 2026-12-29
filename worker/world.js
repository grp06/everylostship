import { normalize } from './evidence.js'
import { overlaps, distance, centers } from './geometry.js'

export const bands = ['approach', 'berthing', 'coastal', 'general', 'harbour', 'overview']
const read = async (env, sql, ...args) =>
  (
    await env.CATALOG.prepare(sql)
      .bind(...args)
      .all()
  ).results
export async function places({ query, env, data, check }) {
  check(env.WORLD_INDEX, 'World index unavailable.', 503)
  const queryParts = (query.get('q') || '').split(',')
  const term = normalize(queryParts[0]),
    suffix = (queryParts[1] || '').trim().toUpperCase(),
    country = (query.get('country') || '').toUpperCase()
  check(
    queryParts.length <= 2 &&
      suffix.length <= 12 &&
      term.length >= 2 &&
      term.length <= 80 &&
      (!country || /^[A-Z]{2}$/.test(country)),
    'Choose a place name and an optional two-letter country code.',
  )
  const rows = await read(
    env,
    `SELECT g.id,g.name,g.country,g.admin,g.kind,g.lat,g.lon,MIN(t.term!=?) AS partial
 FROM gazetteer_terms t JOIN gazetteer g ON g.id=t.place
 WHERE t.term>=? AND t.term<? AND (?='' OR g.country=?) AND (?='' OR g.admin=? OR g.country=?) GROUP BY g.id
 ORDER BY partial,g.population DESC,g.name,g.id LIMIT 31`,
    term,
    term,
    term + '\u{10ffff}',
    country,
    country,
    suffix,
    suffix,
    suffix,
  )
  return data({
    places: rows.slice(0, 30).map(({ partial, ...p }) => ({ ...p, atlas: '/api/atlas?place=' + p.id })),
    more: rows.length > 30,
    attribution: '/data/world/index.json',
  })
}

export async function center(env, id) {
  if (centers.has(id)) return centers.get(id)
  if (!env.WORLD_INDEX || !id || id.length > 35) return
  const [p] = await read(env, 'SELECT lat,lon FROM gazetteer WHERE id=?', id)
  if (p) return [p.lat, p.lon]
}
export function contains(rings, lat, lon) {
  let inside = false
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i - 1],
        [a, b] = ring[i]
      if (y > lat !== b > lat && lon < ((a - x) * (lat - y)) / (b - y) + x) inside = !inside
    }
  }
  return inside
}
export async function geography(env, scope, band) {
  const { lat, lon, radiusKm } = scope
  const lo = lat - radiusKm / 111,
    hi = lat + radiusKm / 111
  const [waters, near, counts] = await Promise.all([
    read(
      env,
      `SELECT g.id,g.name,g.kind,w.rings FROM waters w JOIN gazetteer g ON g.id=w.place
   WHERE w.south<=? AND w.north>=? AND w.west<=? AND w.east>=? ORDER BY g.name`,
      lat,
      lat,
      lon,
      lon,
    ),
    read(
      env,
      `SELECT id,name,country,lat,lon FROM gazetteer WHERE kind='city' AND lat BETWEEN ? AND ?
 AND (abs(lon-?)<=? OR abs(lon-?)>=360-?)`,
      lo,
      hi,
      lon,
      span(lat, radiusKm),
      lon,
      span(lat, radiusKm),
    ),
    read(
      env,
      `SELECT y,x,band,n FROM chart_cells WHERE y BETWEEN ? AND ? AND (? IS NULL OR band=?) ORDER BY band,y,x`,
      Math.floor(lo * 4) - 1,
      Math.floor(hi * 4),
      band,
      band,
    ),
  ])
  const places = near
    .map((p) => ({ ...p, km: km(scope, p) }))
    .filter((p) => p.km <= radiusKm)
    .sort((a, b) => a.km - b.km || a.id.localeCompare(b.id))
    .slice(0, 30)
  const named = waters
    .filter((w) => contains(JSON.parse(w.rings), lat, lon))
    .map(({ id, name, kind }) => ({ id, name, kind }))
  // If the map has no place name at all, offer nearby archive search terms only.
  const context = []
  if (!places.length && !named.length) {
    const max = 250
    const width = span(lat, max)
    const outer = await read(
      env,
      `SELECT id,name,country,lat,lon FROM gazetteer WHERE kind='city' AND lat BETWEEN ? AND ?
   AND (abs(lon-?)<=? OR abs(lon-?)>=360-?)`,
      lat - max / 111,
      lat + max / 111,
      lon,
      width,
      lon,
      width,
    )
    for (const p of outer
      .map((p) => ({ ...p, d: km(scope, p) }))
      .filter((p) => p.d > radiusKm && p.d <= max)
      .sort((a, b) => a.d - b.d || a.id.localeCompare(b.id))
      .slice(0, 3)) {
      context.push({ id: p.id, name: p.name, country: p.country })
    }
  }
  const totals = {},
    cells = []
  for (const row of counts)
    if (overlaps(scope, row.y, row.x)) {
      totals[row.band] = (totals[row.band] || 0) + row.n
      cells.push({ south: row.y / 4, west: row.x / 4, band: row.band, features: row.n })
    }
  return {
    waters: named,
    nearbyContextOnly: context,
    towns: places.map(({ name, id, country }) => ({ id, name, country })),
    charts: {
      totals,
      cells,
      notice:
        'NOAA ENC Direct wreck points. Scales overlap. Do not sum as ship counts or use for navigation.',
    },
    attribution: '/data/world/index.json',
  }
}
const rad = Math.PI / 180
const km = (s, p) => distance(s.lat * rad, p.lat * rad, (p.lon - s.lon) * rad)
function span(lat, radiusKm) {
  const d = radiusKm / 6371.0088
  return Math.abs(lat) * rad + d >= Math.PI / 2
    ? 180
    : Math.asin(Math.sin(d) / Math.cos(lat * rad)) / rad + 1e-8
}
