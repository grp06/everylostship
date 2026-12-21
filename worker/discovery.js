import { circle, overlaps, centers, includes } from './geometry.js'
import { geography } from './world.js'
import { normalize } from './evidence.js'

export function cell({ lat, lon }) {
  const y = Math.min(359, Math.floor(lat * 4))
  const x = Math.abs(lat) === 90 ? 0 : lon === 180 ? -720 : Math.floor(lon * 4)
  const key = y + 360 + '-' + (x + 720)
  return { y, x, place: 'grid-' + key, question: 'explore-' + key }
}
export async function nearby({ all }, scope) {
  const dy = scope.radiusKm / 111
  const results = await all(
    'SELECT * FROM public_cells WHERE y BETWEEN ? AND ? ORDER BY observations DESC,question',
    Math.floor((scope.lat - dy) * 4) - 1,
    Math.floor((scope.lat + dy) * 4),
  )
  return results
    .filter((p) => overlaps(scope, p.y, p.x))
    .map(({ y, x, ...p }) => ({
      ...p,
      south: y / 4,
      west: x / 4,
      book: '/api/coast/book?place=' + p.place + '&question=' + p.question,
      investigations: '/api/investigations?question=' + p.question,
    }))
}

export async function prepareArea(ctx) {
  const { b, check, one, env } = ctx
  check(env.WORLD_INDEX, 'Install the world index before starting a new area.', 503)
  check(
    !Object.hasOwn(b, 'place') && !Object.hasOwn(b, 'question'),
    'Choose a circle and optionally join an existing question.',
  )
  const scope = circle(b.scope, check)
  let area = cell(scope)
  if (b.join !== undefined) {
    check(typeof b.join === 'string' && /^explore-\d+-\d+$/.test(b.join), 'Invalid area question.')
    area = await one('SELECT y,x,place,question FROM public_cells WHERE question=?', b.join)
    check(area && overlaps(scope, area.y, area.x), 'Choose a visible question overlapping this circle.', 409)
  }
  const { towns, waters, nearbyContextOnly } = await geography(env, scope, null)
  const anchors = []
  function add(name, role) {
    if (
      name &&
      name.length <= 70 &&
      normalize(name).length >= 3 &&
      !anchors.some((a) => normalize(a.name) === normalize(name))
    )
      anchors.push({ name, role })
  }
  for (const [id, pos] of centers) {
    if (includes(scope, pos)) add((await one('SELECT name FROM coast_places WHERE id=?', id))?.name, 'town')
  }
  for (const t of towns) add(t.name, 'town')
  for (const t of nearbyContextOnly) add(t.name, 'context')
  for (const w of waters) {
    add(w.name, 'waters')
    if (/^(North|South) (Atlantic|Pacific) Ocean$/.test(w.name)) add(w.name.replace(/ Ocean$/, ''), 'waters')
  }
  return { ...area, scope, anchors }
}

export function areaWrites({ q }, a, id) {
  const { place, question, y, x, scope, anchors } = a
  return [
    q(
      `INSERT OR IGNORE INTO coast_places(id,name) SELECT ?,? WHERE EXISTS(SELECT 1 FROM runs WHERE id=?)`,
      place,
      'Open research area ' + place.slice(5),
      id,
    ),
    q(
      `INSERT OR IGNORE INTO coast_questions SELECT ?,?,'Which maritime incidents do historical sources associate with this area?',1500,?,NULL,NULL WHERE EXISTS(SELECT 1 FROM runs WHERE id=?) ON CONFLICT(id) DO UPDATE SET last_year=max(last_year,excluded.last_year)`,
      question,
      place,
      new Date().getUTCFullYear(),
      id,
    ),
    q(
      'INSERT OR IGNORE INTO discovery_cells SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM runs WHERE id=?)',
      question,
      y,
      x,
      id,
    ),
    q(
      'INSERT INTO expedition_scope SELECT id,?,?,? FROM runs WHERE id=?',
      scope.lat,
      scope.lon,
      scope.radiusKm,
      id,
    ),
    q('INSERT INTO discovery_context SELECT id,? FROM runs WHERE id=?', JSON.stringify(anchors), id),
  ]
}
export async function areaBrief(ctx, scope, blind) {
  const row = await ctx.one('SELECT anchors FROM discovery_context WHERE run=?', ctx.r.id)
  if (!row) return {}
  const anchors = JSON.parse(row.anchors)
  return {
    anchors,
    allowUnplaced: anchors.length === 0,
    nearby: blind ? [] : await nearby(ctx, scope),
    locationRule:
      'The requested locality takes priority. Context towns are OUTSIDE the circle. Never switch the research to one of them. Quote a local anchor in the source. A regional mention is a lead only. With no anchors, use anchor=unplaced and event=mention only for a source explicitly naming the vessel. Never infer a wreck position. Record an attempt if no source qualifies.',
  }
}
export async function checkAnchor(ctx, task) {
  const { b, one, check, r } = ctx
  const row = await one('SELECT anchors FROM discovery_context WHERE run=?', r.id)
  const anchors = JSON.parse(row.anchors)
  if (!anchors.length && b.anchor === 'unplaced' && b.event === 'mention') {
    task.unplaced = true
    return { name: 'Unplaced lead', role: 'unplaced' }
  }
  const found = anchors.find((a) => a.name === b.anchor)
  check(found, 'Use an approved anchor for this expedition.')
  check(
    found.role === 'town' || b.event === 'mention',
    'Use mention for broad water names and out-of-circle context. They cannot locate an incident.',
  )
  task.name = found.name
  return found
}
