import { fold, search, record } from './library.js'

const noteID = /^[a-f0-9]{32}$/
const shipID = /^w:[a-z0-9-]{1,100}$/
const factSQL = `SELECT v.id,v.question,v.name,v.craft,v.event_date AS date,v.event,v.citation,
 v.origin,h.source,h.sequences,COALESCE(m.anchor,p.name) AS locality,m.role
 FROM coast_visible v JOIN coast_passages h ON h.id=v.passage
 JOIN coast_questions q ON q.id=v.question JOIN coast_places p ON p.id=q.place
 LEFT JOIN discovery_mentions m ON m.note=v.id WHERE v.kind='fact'`
const publicFact = ({ origin, source, sequences, ...visible }) => visible
const fact = (ctx, id) => ctx.one(factSQL + ' AND v.id=?', id)
const names = async (ctx, id) =>
  (
    await ctx.all(
      `SELECT DISTINCT object FROM research_public
 WHERE subject=? AND predicate='formerly_named' AND kind='claim' ORDER BY object LIMIT 5`,
      id,
    )
  ).map((row) => row.object)
const catalogRow = (row) => ({
  id: 'w:' + row.slug,
  name: row.name,
  date: row.year ? String(row.year) : null,
  craft: row.kind || null,
  citation: '/api/wrecks/' + row.slug,
})

function reasons(a, z, aliases = []) {
  const out = []
  if (a.name && z.name) {
    if (fold(a.name) === fold(z.name)) out.push('matching_name')
    else if (aliases.some((alias) => fold(alias) === fold(z.name))) out.push('reported_former_name')
    else out.push('different_names')
  }
  if (a.date && z.date) {
    const precision = Math.min(a.date.length, z.date.length)
    if (a.date.slice(0, precision) !== z.date.slice(0, precision)) out.push('dates_differ')
    else out.push(precision === 10 ? 'matching_day' : precision === 7 ? 'matching_month' : 'matching_year')
  }
  if (a.craft && z.craft)
    out.push(fold(a.craft) === fold(z.craft) ? 'matching_craft' : 'different_craft_labels')
  if (a.event && z.event && a.event === z.event && a.event !== 'mention') out.push('matching_event')
  if (a.role !== 'unplaced' && a.locality && a.locality === z.locality) out.push('shared_place_name')
  if ([a.role, z.role].some((r) => r === 'waters' || r === 'context')) out.push('regional_mention_only')
  if (a.role === 'unplaced' || z.role === 'unplaced') out.push('no_location_evidence')
  if (z.source) {
    const sequences = new Set(JSON.parse(a.sequences))
    const copy = JSON.parse(z.sequences).some((x) => sequences.has(x))
    if (a.source === z.source || copy) out.push('possible_reprint')
    else if (a.origin && z.origin && a.origin !== z.origin) out.push('distinct_source_series')
    else out.push('independence_unknown')
  } else out.push('catalog_lead')
  return out
}
const comparable = (signals) =>
  signals.includes('matching_name') ||
  signals.includes('reported_former_name') ||
  (signals.includes('matching_day') &&
    signals.includes('matching_craft') &&
    signals.includes('matching_event'))
const candidate = (a, z, aliases) => ({ record: publicFact(z), signals: reasons(a, z, aliases) })

export async function decisions(ctx, ids, after = '', byReading = false) {
  if (!ids.length) return []
  const targets = JSON.stringify(ids)
  const rows = await ctx.all(
    `WITH targets AS (SELECT value AS id FROM json_each(?))
 SELECT v.*, CASE WHEN EXISTS(SELECT 1 FROM visible_readings w WHERE w.pair=v.pair
 AND w.dimension=v.dimension AND v.verdict<>w.verdict) THEN 'contested' ELSE 'proposed' END AS status
 FROM visible_readings v WHERE v.id>? AND ${byReading ? 'v.id IN targets' : '(v.subject IN targets OR v.other IN targets OR v.ship IN targets)'}
 ORDER BY v.id LIMIT 51`,
    targets,
    after,
  )
  return rows.map(({ pair, reasons, other, ship, ...row }) => ({
    ...row,
    target: other || ship,
    signals: JSON.parse(reasons),
  }))
}

export async function resolve(ctx) {
  const { query, env, check, data, all } = ctx
  const id = query.get('id'),
    after = query.get('after') || ''
  check(
    typeof id === 'string' && (noteID.test(id) || shipID.test(id)) && (!after || noteID.test(after)),
    'Choose a visible observation or catalog record.',
  )
  const rows = await decisions(ctx, [id], after)
  const result = {
    id,
    readings: rows.slice(0, 50),
    next: rows.length > 50 ? rows[49].id : null,
    notice:
      'Proposals compare reports. Shared names, dates or chart cells cannot identify a physical site. Contradictions stay visible.',
  }
  if (shipID.test(id)) {
    const row = await record(env, id.slice(2))
    check(row && !JSON.parse(row.detail).redirect, 'Unknown catalog page.', 404)
    const linked = rows.slice(0, 50).map((r) => r.subject)
    const observations = linked.length
      ? await all(
          factSQL + ' AND v.id IN (SELECT value FROM json_each(?)) ORDER BY v.id',
          JSON.stringify(linked),
        )
      : []
    return data({ ...result, record: catalogRow(row), observations: observations.map(publicFact) })
  }
  const a = await fact(ctx, id)
  check(a, 'Unknown public observation.', 404)
  const aliases = await names(ctx, id)
  const terms = [...new Set([a.name, ...aliases].filter(Boolean))]
  const matches = await all(
    factSQL +
      ` AND v.id<>? AND
 (v.name COLLATE NOCASE IN (SELECT value FROM json_each(?)) OR (v.event_date=? AND v.craft=? AND v.event=? AND length(v.event_date)=10))
 ORDER BY v.question=? DESC, v.event_date=? DESC, v.id LIMIT 41`,
    id,
    JSON.stringify(terms),
    a.date,
    a.craft,
    a.event,
    a.question,
    a.date,
  )
  const catalog = new Map()
  for (const term of terms.slice(0, 3)) {
    if (!env.CATALOG || !fold(term)) continue
    const results = await search(env, { q: term, limit: 15 })
    for (const c of results.items)
      if (c.slug && fold(c.name) === fold(term)) catalog.set(c.slug, catalogRow(c))
  }
  const candidates = [...matches.slice(0, 40), ...catalog.values()]
    .map((z) => candidate(a, z, aliases))
    .filter((c) => comparable(c.signals))
    .sort((a, b) => score(b.signals) - score(a.signals))
  return data({
    ...result,
    record: publicFact(a),
    aliases,
    candidates,
    moreObservations: matches.length > 40,
    candidateScope:
      'Up to 40 observations and 15 catalog hits per name for the first three names. Order suggests what to check first.',
  })
}

function score(s) {
  return (
    4 * Number(s.includes('matching_name')) +
    3 * Number(s.includes('matching_day')) +
    Number(s.includes('matching_craft')) +
    Number(s.includes('matching_event')) +
    Number(s.includes('shared_place_name')) -
    5 * Number(s.includes('possible_reprint')) -
    Number(s.includes('dates_differ'))
  )
}

export async function assess(ctx) {
  const { b, r, settings, check, digest, one, run, uuid, data } = ctx
  check(settings.mode !== 'coast-blind', 'Blind assignments cannot resolve identities.', 403)
  const fields = ['assignment', 'retry', 'subject', 'target', 'dimension', 'verdict']
  check(
    Object.keys(b).length === fields.length &&
      fields.every((k) => typeof b[k] === 'string') &&
      noteID.test(b.assignment) &&
      noteID.test(b.subject) &&
      (noteID.test(b.target) || shipID.test(b.target)) &&
      b.subject !== b.target &&
      /^[a-zA-Z0-9_-]{8,64}$/.test(b.retry) &&
      ['vessel', 'incident', 'site'].includes(b.dimension) &&
      ['same', 'different'].includes(b.verdict),
    'Choose two records, a dimension and a verdict.',
  )
  const payload = await digest(JSON.stringify(fields.map((k) => b[k])))
  const receipt = async () => {
    const row = await one(
      `SELECT i.id,i.payload,i.shared,EXISTS(SELECT 1 FROM visible_readings v WHERE v.id=i.id) AS posted
   FROM identity_readings i JOIN coast_tasks t ON t.id=i.task WHERE i.task=? AND i.retry=? AND t.run=?`,
      b.assignment,
      b.retry,
      r.id,
    )
    if (!row) return
    check(row.payload === payload, 'Retry key already used.', 409)
    return data({ id: row.id, shared: !!row.shared, posted: !!row.posted })
  }
  const prior = await receipt()
  if (prior) return prior
  const a = await fact(ctx, b.subject)
  check(a && a.question === settings.target, 'Choose an observation in the current question.', 409)
  const ship = shipID.test(b.target) ? b.target : null
  let z
  if (ship) {
    const row = await record(ctx.env, ship.slice(2))
    if (row && !JSON.parse(row.detail).redirect) z = catalogRow(row)
  } else z = await fact(ctx, b.target)
  check(z, 'Select a visible second record.', 409)
  const signals = reasons(a, z, await names(ctx, b.subject))
  check(comparable(signals), 'No comparable evidence for this pair.', 409)
  if (b.dimension === 'site')
    check(
      !ship &&
        a.event !== 'mention' &&
        z.event !== 'mention' &&
        signals.includes('shared_place_name') &&
        signals.includes('distinct_source_series'),
      'Site proposals need distinct source series and the same local place name.',
      409,
    )
  if (b.dimension === 'incident')
    check(
      a.event !== 'mention' && z.event !== 'mention' && z.date,
      'Regional mentions cannot identify an incident.',
      409,
    )
  let alias = null
  if (signals.includes('reported_former_name')) {
    const links = await ctx.all(
      "SELECT id,object FROM research_public WHERE subject=? AND predicate='formerly_named' AND kind='claim' ORDER BY id",
      a.id,
    )
    alias = links.find((link) => fold(link.object) === fold(z.name))?.id
    check(alias, 'Former name is no longer visible.', 409)
  }
  const pair = [a.id, z.id].sort().join('|')
  await run(
    `INSERT OR IGNORE INTO identity_readings(id,task,retry,person,subject,other,ship,alias_ref,dimension,verdict,pair,reasons,payload,created,shared)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM coast_tasks t JOIN runs r ON t.run=r.id
 WHERE t.id=? AND r.id=? AND t.question=? AND t.finished IS NULL AND r.stopped=0 AND r.expires>?
 AND (SELECT count(*) FROM identity_readings WHERE task=t.id)<12
 AND EXISTS(SELECT 1 FROM coast_visible WHERE id=?)
 AND (? IS NULL OR EXISTS(SELECT 1 FROM coast_visible WHERE id=?))`,
    uuid(),
    b.assignment,
    b.retry,
    r.person,
    a.id,
    ship ? null : z.id,
    ship,
    alias,
    b.dimension,
    b.verdict,
    pair,
    JSON.stringify(signals),
    payload,
    Date.now(),
    +settings.share,
    b.assignment,
    r.id,
    settings.target,
    Date.now(),
    a.id,
    ship ? null : z.id,
    z.id,
  )
  const saved = await receipt()
  check(
    saved,
    'Inactive assignment, unavailable evidence or an existing opinion. Withdraw the earlier opinion before replacing it.',
    409,
  )
  return saved
}

export async function shareReading(ctx) {
  const { b, person, one, run, data, check } = ctx
  const row = await one('SELECT id FROM identity_readings WHERE id=? AND person=?', b.id, person.id)
  if (!row) return
  const wrote = await run(
    `UPDATE OR IGNORE identity_readings SET shared=? WHERE id=? AND person=? AND
 (?=0 OR (EXISTS(SELECT 1 FROM coast_visible WHERE id=identity_readings.subject)
 AND (alias_ref IS NULL OR EXISTS(SELECT 1 FROM research_public WHERE id=identity_readings.alias_ref))
 AND (other IS NULL OR EXISTS(SELECT 1 FROM coast_visible WHERE id=identity_readings.other))))`,
    +b.share,
    b.id,
    person.id,
    +b.share,
  )
  // D1 counts writes by the publication and recognition triggers, too.
  check(wrote.meta.changes > 0, 'Evidence unavailable or opinion already shared.', 409)
  return data({ shared: b.share, posted: !!(await one('SELECT 1 FROM visible_readings WHERE id=?', b.id)) })
}
