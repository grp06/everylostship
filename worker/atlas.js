import { widerExample } from './coastal-wider.js'
import { coastalDiscovery, mappedQuestion } from './coastal.js'
import { investigations as studies } from './questions.js'
import { places as searchPlaces, center, geography, bands } from './world.js'
import { nearby, cell } from './discovery.js'
import { circle, centers, includes, overlaps, distance } from './geometry.js'
export { centers, overlaps }
export async function scopeWrites({ b, env, q, check }, id, place) {
  if (b.scope === undefined) return []
  const scope = circle(b.scope, check)
  if (place) check(includes(scope, centers.get(place)), 'The selected town center lies outside this area.')
  else {
    check(typeof b.ship === 'string' && b.ship.startsWith('w:'), 'Choose a catalog record in this area.')
    const points = await env.CATALOG.prepare('SELECT y,x FROM atlas WHERE slug=?').bind(b.ship.slice(2)).all()
    check(
      points.results.some((p) => overlaps(scope, p.y, p.x)),
      'This record has no overlapping map cell.',
    )
  }
  return [
    q(
      'INSERT INTO expedition_scope SELECT id,?,?,? FROM runs WHERE id=?',
      scope.lat,
      scope.lon,
      scope.radiusKm,
      id,
    ),
  ]
}
export async function assignmentArea(one, run) {
  const scope = await one('SELECT lat,lon,radiusKm FROM expedition_scope WHERE run=?', run)
  return scope
    ? {
        scope,
        scopeNotice:
          'Search area only. Verify the place in historical sources. A cell overlap cannot establish an incident location.',
      }
    : {}
}

// Only for a genuinely empty, unfiltered circle. Find one useful expansion
// using the same public-square intersection test (including at the date line).
// Keep any example separate from the wider count and all in-scope data.
async function widerSearch(read, scope) {
  if (scope.radiusKm >= 250) return
  const dy = 250 / 111
  const cells = await read(
    'SELECT y,x,count(*) records FROM atlas WHERE y BETWEEN ? AND ? GROUP BY y,x',
    Math.floor((scope.lat - dy) * 4) - 1,
    Math.floor((scope.lat + dy) * 4),
  )
  for (let km = scope.radiusKm * 2; ; km *= 2) {
    const radiusKm = Math.min(250, km)
    const search = { ...scope, radiusKm }
    let reports = 0
    const matches = []
    for (const p of cells) {
      if (!overlaps(search, p.y, p.x)) continue
      reports += p.records
      matches.push(p)
    }
    if (reports) return { wider: { radiusKm, reports }, outside: widerExample(matches) }
    if (radiusKm === 250) return
  }
}

export async function atlas(ctx) {
  const { env, all, check, data, path, query } = ctx
  if (path === '/api/atlas/places') return searchPlaces(ctx)
  if (path === '/api/atlas/world-index') {
    check(env.WORLD_INDEX, 'No world data.', 503)
    const row = await env.CATALOG.prepare('SELECT metadata FROM world_info WHERE id=?').bind(1).first()
    return data(JSON.parse(row.metadata))
  }
  check(env.CATALOG, 'Catalog unavailable.', 503)
  const read = async (sql, ...args) =>
    (
      await env.CATALOG.prepare(sql)
        .bind(...args)
        .all()
    ).results
  // Attach the same coarse square used by reports, even for studies on later pages.
  const getStudies = async (filter = '', params = []) => {
    const matches = await read(
      `SELECT DISTINCT slug,y,x FROM atlas WHERE slug IN (SELECT value FROM json_each(?)) ${filter} ORDER BY slug,y,x`,
      JSON.stringify([...studies.keys()]),
      ...params,
    )
    const cells = new Map(matches.map(({ slug, y, x }) => [slug, { south: y / 4, west: x / 4 }]))
    return [...studies.values()]
      .filter((s) => !filter || cells.has(s.slug))
      .map((s) => ({ ...s, ...cells.get(s.slug) }))
  }
  if (path === '/api/atlas/studies') return data({ studies: await getStudies() })
  const info = JSON.parse((await read('SELECT metadata FROM atlas_info WHERE id=1'))[0].metadata)
  if (path === '/api/atlas/coverage') return data(info)
  const world = path === '/api/atlas/world'
  check(world || path === '/api/atlas', 'Unknown atlas route.', 404)
  const allowed = [
    'source',
    'from',
    'to',
    'type',
    ...(world ? [] : ['lat', 'lon', 'place', 'radiusKm', 'after', 'band', 'cells', 'focus']),
  ]
  for (const k of query.keys())
    check(allowed.includes(k) && query.getAll(k).length === 1, 'Unknown or repeated parameter.')
  function number(k, otherwise) {
    if (!query.has(k)) return otherwise
    check(/^-?\d{1,10}(\.\d{1,10})?$/.test(query.get(k)), 'Invalid number.')
    return Number(query.get(k))
  }
  const source = query.get('source'),
    kind = query.get('type')
  const from = number('from', 1),
    to = number('to', 9999)
  check(
    Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to <= 9999 && to >= from,
    'Invalid year range.',
  )
  const filters = [],
    args = []
  if (source !== null) {
    check(
      info.sources.some((s) => s.id === source),
      'Unknown source.',
    )
    filters.push('source=?')
    args.push(source)
  }
  if (kind !== null) {
    check(kind.trim() && kind.length <= 128, 'Invalid type.')
    filters.push('kind=? COLLATE NOCASE')
    args.push(kind.trim())
  }
  if (query.has('from') || query.has('to')) {
    filters.push('year BETWEEN ? AND ?')
    args.push(from, to)
  }
  const common = {
    edition: info.edition,
    coverage: '/api/atlas/coverage',
    notice: info.notice,
    unmappedSources: info.sources.filter((s) => !s.indexed && (!source || s.id === source)).map((s) => s.id),
    attribution: info.sources.filter((s) => s.indexed && (!source || source === s.id)),
  }
  if (world) {
    const cells = await read(
      env.WORLD_TOTALS && !filters.length
        ? 'SELECT south,west,records FROM world_totals ORDER BY 1,2'
        : `SELECT CAST((y+360)/20 AS INTEGER)*5-90 south,
    CAST((x+720)/20 AS INTEGER)*5-180 west,COUNT(*) records FROM atlas
    ${filters.length ? 'WHERE ' + filters.join(' AND ') : ''} GROUP BY 1,2 ORDER BY 1,2`,
      ...args,
    )
    return data({ ...common, cellDegrees: 5, cells })
  }
  const band = query.get('band')
  check(!query.has('band') || (env.WORLD_INDEX && bands.includes(band)), 'Choose a chart scale.')
  const town = await center(env, query.get('place'))
  check(
    !query.has('place') || (town && !query.has('lat') && !query.has('lon')),
    'Use one known town or a center.',
  )
  const scope = circle(
    { lat: number('lat', town?.[0]), lon: number('lon', town?.[1]), radiusKm: number('radiusKm', 25) },
    check,
  )
  const after = number('after', 0)
  check(Number.isSafeInteger(after) && after >= 0, 'Invalid cursor.')
  const filtered = filters.length > 0
  const dy = scope.radiusKm / 111
  filters.push('y BETWEEN ? AND ?')
  args.push(Math.floor((scope.lat - dy) * 4) - 1, Math.floor((scope.lat + dy) * 4))
  const where = filters.join(' AND ')
  const candidates = await read(
    'SELECT y,x,count(*) records FROM atlas WHERE ' + where + ' GROUP BY y,x ORDER BY y,x',
    ...args,
  )
  const cells = candidates.filter((p) => overlaps(scope, p.y, p.x))
  // A marker may only narrow this result to its overlapping public cells.
  // Clients can page through one cluster without scanning every other report.
  const selected = query.get('cells')
  let keys = cells.map((p) => p.y * 1440 + p.x)
  if (selected !== null) {
    check(selected.length <= 8192 && /^-?\d{1,6}(,-?\d{1,6})*$/.test(selected), 'Invalid cell filter.')
    const wanted = new Set(selected.split(',').map(Number))
    keys = keys.filter((id) => wanted.has(id))
  }
  const ids = JSON.stringify(keys)
  const rows = keys.length
    ? await read(
        `SELECT id,y,x,slug,source,name,year,kind,citation FROM atlas WHERE ${where}
    AND y*1440+x IN (SELECT value FROM json_each(?)) AND id>? ORDER BY id LIMIT 51`,
        ...args,
        ids,
        after,
      )
    : []
  const page = {
    records: rows.slice(0, 50).map(({ id, y, x, slug, ...row }) => ({
      ...row,
      slug,
      south: y / 4,
      west: x / 4,
      detail: '/api/wrecks/' + slug,
      ship: 'w:' + slug,
      case: '/api/case/w:' + slug,
      resolution: '/api/coast/resolve?id=w:' + slug,
    })),
    next: rows.length > 50 ? rows[49].id : null,
  }
  // A shared report may be beyond this page. Restrict it to the same
  // filters and intersecting squares, without changing the paging cursor.
  if (query.has('focus')) {
    const slug = query.get('focus')
    check(/^[a-z0-9-]{1,100}$/.test(slug), 'Invalid report.')
    const [point] = await read(
      `SELECT y,x FROM atlas WHERE slug=? AND ${where}
       AND y*1440+x IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT 1`,
      slug,
      ...args,
      ids,
    )
    page.focus = point ? { slug, south: point.y / 4, west: point.x / 4, detail: '/api/wrecks/' + slug } : null
  }
  if (selected !== null) return data(page)
  const places = [...centers.entries()].filter(([, p]) => includes(scope, p)).map(([k]) => k)
  const questions = places.length
    ? await all(
        `SELECT q.id,q.place,q.prompt,p.notes,p.comparisons FROM coast_questions q
     JOIN coast_progress p ON p.question=q.id WHERE q.place IN (SELECT value FROM json_each(?)) ORDER BY q.id`,
        JSON.stringify(places),
      )
    : []
  // Surface questions for the nearest town first.
  const radians = Math.PI / 180
  function townDistance(q) {
    const [lat, lon] = centers.get(q.place)
    return distance(scope.lat * radians, lat * radians, (scope.lon - lon) * radians)
  }
  questions.sort((a, b) => townDistance(a) - townDistance(b))
  // Editorial references have no chart geometry. Report filters and cursors
  // continue to describe only the indexed reports, never a reading list.
  const discover = env.WORLD_INDEX && !after && !filtered
  const [related, area, mapped, expansion] = await Promise.all([
    env.WORLD_INDEX ? nearby(ctx, scope) : [],
    env.WORLD_INDEX ? geography(env, scope, band) : null,
    discover ? mappedQuestion(env, page.records) : null,
    discover && !cells.length ? widerSearch(read, scope) : null,
  ])
  const active = [...questions.map((q) => q.id), ...related.map((q) => q.question)]
  const published = active.length
    ? await all(
        'SELECT question, COUNT(*) AS n FROM shared_investigations WHERE question IN (SELECT value FROM json_each(?)) GROUP BY question',
        JSON.stringify(active),
      )
    : []
  const count = new Map(published.map((row) => [row.question, row.n]))
  return data({
    ...common,
    scope,
    ...(env.WORLD_INDEX
      ? {
          geography: area,
          discovery: {
            ...(discover ? { coastal: coastalDiscovery(area, mapped, expansion?.wider, scope, expansion?.outside) } : {}),
            question: cell(scope).question,
            start: '/api/coast/explore',
            nearby: related.map((row) => ({ ...row, published: count.get(row.question) || 0 })),
            notice: 'Search coverage is incomplete. An empty result is not evidence of absence.',
          },
        }
      : {}),
    studies:
      !after && cells.length
        ? await getStudies(`AND ${where} AND y*1440+x IN (SELECT value FROM json_each(?))`, [...args, ids])
        : [],
    cellDegrees: 0.25,
    match:
      'Source cells intersecting the circle. Town questions use the town center. Gaps indicate unknown coverage.',
    totalRecords: cells.reduce((n, p) => n + p.records, 0),
    cells: cells.map(({ y, x, records }) => ({ south: y / 4, west: x / 4, records })),
    ...page,
    questions: questions.map((q) => ({
      ...q,
      published: count.get(q.id) || 0,
      book: '/api/coast/book?place=' + q.place + '&question=' + q.id,
      investigations: '/api/investigations?question=' + q.id,
    })),
  })
}
