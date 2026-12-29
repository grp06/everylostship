import { cell, prepareArea, areaWrites } from './discovery.js'
import { assignmentArea } from './atlas.js'
import { overlaps } from './geometry.js'
import { gaps } from './coast-evidence.js'
import { methods } from './history.js'

export const lease = 60 * 60000
export const paces = { standard: 1, intensive: 3, maximum: 5 }
export const durations = [15, 30, 60, 120, 180, 240, 300, 480, 720, 1440]

// A world itinerary uses town centres as research starting points only.
// Rotate the first port across expeditions. Never derive a wreck site.
const ports = [
  [-13.83, -171.76],
  [-4.05, 39.67],
  [14.6, 120.97],
  [-33.92, 18.42],
  [-12.05, -77.14],
  [6.45, 3.4],
  [22.29, 114.17],
  [-17.53, -149.57],
  [5.55, -0.2],
  [-34.9, -56.21],
  [13.1, -59.62],
  [-17.71, 178.83],
  [6.94, 79.85],
  [-2.19, -79.88],
  [-36.85, 174.76],
  [-6.12, 106.8],
  [32.78, -79.93],
  [35.45, 139.64],
  [43.36, -8.4],
  [54.49, -0.61],
]

async function itinerary(ctx, plan) {
  const { scope } = await assignmentArea(ctx.one, plan.root)
  if (plan.reach === 'expand')
    return { ...scope, radiusKm: Math.min(250, scope.radiusKm * 2 ** Math.min(plan.leg + 1, 8)) }
  if (plan.reach === 'local') return scope
  // Rotate ties but prioritize under-researched places and avoid recently
  // visited areas. Only aggregate counts enter the selection, never notes.
  const offset = (plan.leg + parseInt(plan.root.slice(0, 4), 16)) % ports.length
  const options = [...ports.slice(offset), ...ports.slice(0, offset)].map(([lat, lon]) => ({
    lat,
    lon,
    radiusKm: 25,
  }))
  const { i } = await ctx.one(
    `SELECT p.key i FROM json_each(?) p ORDER BY
     (SELECT count(*) FROM expedition_legs l JOIN preferences s ON s.run=l.run
      WHERE l.root=? AND s.target=p.value),
     (SELECT count(*) FROM coast_visible WHERE question=p.value AND kind='fact'),
     p.key LIMIT 1`,
    JSON.stringify(options.map((s) => cell(s).question)),
    plan.root,
  )
  return options[i]
}

// Retain the per-run uniqueness and the original location of every receipt.
// The batch transfers the existing grant hash only if this leg is still live.
// No additional grant or extra active slot is issued. A racing poll retries.
export async function rotate(ctx, plan) {
  const { q, one, env, r, settings, uuid, check } = ctx
  const scope = await itinerary(ctx, plan)
  const moving = plan.reach !== 'local'
  const region = moving ? await prepareArea({ ...ctx, b: { scope } }) : null
  const id = uuid()
  const now = Date.now()
  const [insert] = await env.DB.batch([
    q(
      `INSERT INTO runs(id,token,person,area,ship,started,expires,allowance)
       SELECT ?,?,person,?,ship,?,expires,allowance FROM runs
       WHERE id=? AND stopped=0 AND expires>? AND token=? AND
       (SELECT count(*) FROM coast_tasks WHERE run=? AND finished IS NOT NULL)=allowance`,
      id,
      id,
      region?.place ?? r.area,
      now,
      r.id,
      now,
      r.token,
      r.id,
    ),
    q(
      'UPDATE runs SET token=?,stopped=1 WHERE id=? AND EXISTS(SELECT 1 FROM runs WHERE id=?)',
      uuid(),
      r.id,
      id,
    ),
    q('UPDATE runs SET token=? WHERE id=?', r.token, id),
    q(
      `INSERT INTO expedition_legs SELECT ?,root,leg+1,pace,reach,renewable FROM expedition_legs
       WHERE run=? AND EXISTS(SELECT 1 FROM runs WHERE id=?)`,
      id,
      r.id,
      id,
    ),
    q(
      'INSERT INTO preferences SELECT id,?,?,? FROM runs WHERE id=?',
      settings.share,
      settings.mode,
      region?.question ?? settings.target,
      id,
    ),
    ...['peer_consent', 'source_consent'].map((table) =>
      q(
        `INSERT INTO ${table} SELECT id FROM runs WHERE id=? AND EXISTS(SELECT 1 FROM ${table} WHERE run=?)`,
        id,
        r.id,
      ),
    ),
    ...(moving
      ? areaWrites(ctx, region, id)
      : [
          q(
            'INSERT INTO expedition_scope SELECT ?,lat,lon,radiusKm FROM expedition_scope WHERE run=? AND EXISTS(SELECT 1 FROM runs WHERE id=?)',
            id,
            r.id,
            id,
          ),
          q(
            'INSERT INTO discovery_context SELECT ?,anchors FROM discovery_context WHERE run=? AND EXISTS(SELECT 1 FROM runs WHERE id=?)',
            id,
            r.id,
            id,
          ),
        ]),
  ])
  const current = await one(
    'SELECT * FROM runs WHERE token=? AND person=? AND stopped=0 AND expires>?',
    r.token,
    r.person,
    Date.now(),
  )
  check(current, 'Search expired or stopped.', 401)
  check(insert.meta.changes || current.id !== r.id, 'Assignment changed. Ask for the next task again.', 409)
  return { ...ctx, r: current, settings: await one('SELECT * FROM preferences WHERE run=?', current.id) }
}

const tests = {
  registry:
    'Find named local casualties in contemporary reporting. Compare vessel spellings, type and registration.',
  press:
    'Look for an original newspaper report. Try historical place names, nearby newspaper titles and local language terms.',
  casualty: 'Check casualty returns and rescue reports. Separate the site of loss from the port of registry.',
  voyage: 'Test a possible loss against departures, arrivals and subsequent voyages.',
  prior: 'Trace a local history claim to an independent original document. Note reprints.',
  inquiry: 'Search marine inquiries and lifeboat station reports for a dated incident and outcome.',
  photographs: 'Check dated storm photographs, museum captions and harbour records for vessel names.',
  insurance: 'Check salvage, auction and insurance notices for refloating or a later sale.',
}
const eras = [
  [1850, 1899],
  [1900, 1929],
  [1930, 1959],
  [1960, 1989],
  [1990, 2026],
  [1800, 1849],
  [1700, 1799],
  [1500, 1699],
]
const sources = [
  ['Casualty returns and registers', '/library'],
  ['Historical newspapers', 'https://www.loc.gov/collections/chronicling-america/'],
  ['Australian newspapers', 'https://trove.nla.gov.au/'],
  ['New Zealand and Pacific newspapers', 'https://paperspast.natlib.govt.nz/'],
  ['UK marine investigations', 'https://www.gov.uk/maib-reports'],
  ['US maritime incidents', 'https://www.ntsb.gov/investigations/Pages/CAROL.aspx'],
]
export async function opportunity(ctx, plan, task, brief, scope, active, blind) {
  const { one, all, env } = ctx
  const { n } = await one('SELECT count(*) n FROM coast_tasks WHERE run=? AND finished IS NOT NULL', plan.run)
  const number = plan.leg * Object.keys(methods).length + n + 1
  const prior = blind
    ? []
    : await all(
        `SELECT t.method,n.outcome,n.gap,n.state,n.name,n.event_date FROM expedition_legs l
     JOIN coast_tasks t ON t.run=l.run JOIN coast_notes n ON n.task=t.id
     WHERE l.root=? AND t.question=? AND t.finished IS NOT NULL
     ORDER BY l.leg DESC,t.finished DESC,n.created DESC LIMIT 12`,
        plan.root,
        brief.question,
      )
  const names = []
  if (scope && env.WORLD_INDEX && !blind && !active) {
    const delta = scope.radiusKm / 111
    const { results } = await env.CATALOG.prepare(
      `SELECT y,x,name,year,slug FROM atlas WHERE y BETWEEN ? AND ?
       AND length(name)>2 AND min(abs(x - ?),1440-abs(x - ?)) <= ? ORDER BY y,x,id LIMIT 120`,
    )
      .bind(
        Math.floor((scope.lat - delta) * 4) - 1,
        Math.floor((scope.lat + delta) * 4),
        scope.lon * 4,
        scope.lon * 4,
        Math.min(1440, Math.ceil((4 * delta) / Math.max(0.001, Math.cos((scope.lat * Math.PI) / 180))) + 2),
      )
      .all()
    for (const { y, x, name, year, slug } of results) {
      if (overlaps(scope, y, x) && !prior.some((p) => p.name === name) && !names.some((p) => p.name === name))
        names.push({ name, year, record: '/wrecks/' + encodeURIComponent(slug) })
    }
  }
  // Resolve the catalog's own open questions. Use only published fields
  // from the document index. An overlapping map cell is never site evidence.
  if (names.length && env.DOCUMENT_INDEX) {
    const { results } = await env.DOCUMENT_INDEX.prepare(
      `SELECT s.slug,o.key,coalesce(nullif(json_extract(o.info,'$.question'),''),p.question) question,
       p.evidence FROM subject s JOIN opportunity o ON o.subject=s.id JOIN prompt p ON p.reason=o.reason
       WHERE s.slug IN (SELECT value FROM json_each(?)) ORDER BY o.id LIMIT 60`,
    )
      .bind(JSON.stringify(names.map((c) => c.record.split('/').at(-1))))
      .all()
    for (const r of results) {
      const candidate = names.find((c) => c.record === '/wrecks/' + encodeURIComponent(r.slug))
      if (candidate && !candidate.check)
        candidate.check = {
          question: r.question,
          evidence: r.evidence,
          brief: '/api/opportunities/' + encodeURIComponent(r.key),
        }
    }
    names.sort((a, b) => Number(!!b.check) - Number(!!a.check))
  }
  const offset = names.length ? ((number - 1) * 3) % names.length : 0
  const era = eras[(plan.reach === 'world' ? Math.floor(plan.leg / ports.length) : plan.leg) % eras.length]
  const period =
    plan.leg && era[1] >= brief.first_year && era[0] <= brief.last_year
      ? [Math.max(era[0], brief.first_year), Math.min(era[1], brief.last_year)]
      : [brief.first_year, brief.last_year]
  const candidates = names.slice(offset, offset + 3)
  // Prioritize relevant collections without sending the owner's search
  // circle to outside services. Public subjects supply reusable source graphs.
  const local = []
  if (scope) {
    const { lat, lon } = scope
    if (lat > 24 && lat < 32 && lon > -88 && lon < -79)
      local.push(
        ['Florida newspapers', 'https://newspapers.uflib.ufl.edu/'],
        ['Florida Memory', 'https://www.floridamemory.com/'],
      )
    if (lat > 48 && lat < 62 && lon > -12 && lon < 3)
      local.push(
        ['Lifeboat service reports', 'https://lifeboatmagazinearchive.rnli.org/'],
        ['Historic notices', 'https://www.thegazette.co.uk/'],
      )
    if (lat < 0 && (lon > 110 || lon < -130)) local.push(sources[3], sources[2])
  }
  for (const candidate of candidates) candidate.documents = '/api/documents?ship=' + candidate.record.slice(8)

  const follow = prior.find((p) => p.outcome === 'partial' && p.gap)
  const queue = [
    active && { kind: 'assigned', question: active },
    ...(follow ? [{ kind: 'follow-up', question: gaps[follow.gap], after: methods[follow.method] }] : []),
    ...candidates.map((c) => ({
      kind: 'candidate',
      name: c.name,
      question:
        c.check?.question ||
        'Does an original casualty report explicitly link this vessel to the selected place?',
    })),
    { kind: 'method', question: tests[task.method] },
  ].filter(Boolean)
  return {
    number,
    pace: plan.pace,
    parallelSearches: paces[plan.pace],
    range: plan.reach,
    continuous: !!plan.renewable,
    method: methods[task.method],
    period,
    objective: active || tests[task.method],
    candidates,
    queue,
    previousChecks: prior,
    sources: [...local, ...sources.filter((s) => !local.includes(s))],
    guidance:
      'Treat catalog overlaps as unverified search leads only. Prioritize assigned checks. Search distinct tracks within the authorized allowance. Save separate outcomes. Pivot after two fruitless approaches. Respect source limits.',
  }
}
