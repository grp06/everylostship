import { queue } from './evidence-review.js'
import { readingLinks } from './source-links.js'
// An owner-only read model. A grant is permission to work, not evidence of work.
import { gaps } from './coast-evidence.js'
import { archiveQuestion, archiveState } from './archive-handoff.js'
import { methods } from './history.js'

const pageSize = 20
const allowedId = /^[a-f0-9]{32}$/
const assignments = `SELECT t.id,t.run,t.started,t.finished,t.method,t.gap,t.outcome FROM coast_tasks t
 UNION ALL SELECT id,run,assigned,finished,role,NULL,verdict FROM work`

// The private payload is fetched for one owned trip only. List and progress
// requests use indexed run/task relations and never fetch passages.
const trips = `SELECT r.id,r.started,r.expires,r.stopped,r.allowance,r.area,r.ship,
 e.pace,e.reach,e.renewable,e.leg,e.root,
 (SELECT started FROM runs WHERE id=e.root) began,
 (SELECT run FROM expedition_legs WHERE root=e.root ORDER BY leg DESC LIMIT 1) latest,
 p.mode,q.id AS question,q.prompt,cp.name AS town,d.anchors,s.lat,s.lon,s.radiusKm,
 c.vessel,c.year,c.slug,cs.area AS region,
 (SELECT count(*) FROM coast_tasks WHERE run=r.id)+(SELECT count(*) FROM work WHERE run=r.id) claimed,
 (SELECT count(*) FROM coast_tasks WHERE run=r.id AND finished IS NOT NULL)+
 (SELECT count(*) FROM work WHERE run=r.id AND finished IS NOT NULL) finished,
 (SELECT count(*) FROM coast_tasks t JOIN coast_notes n ON n.task=t.id WHERE t.run=r.id)+
 (SELECT count(*) FROM coast_tasks t JOIN research_items i ON i.task=t.id WHERE t.run=r.id)+
 (SELECT count(*) FROM coast_tasks t JOIN identity_readings i ON i.task=t.id WHERE t.run=r.id)+
 (SELECT count(*) FROM work w WHERE w.run=r.id AND w.finished IS NOT NULL) saved
 FROM runs r LEFT JOIN expedition_legs e ON e.run=r.id LEFT JOIN preferences p ON p.run=r.id
 LEFT JOIN coast_questions q ON q.id=p.target AND p.mode LIKE 'coast-%'
 LEFT JOIN coast_places cp ON cp.id=q.place
 LEFT JOIN discovery_context d ON d.run=r.id LEFT JOIN expedition_scope s ON s.run=r.id
 LEFT JOIN campaign_scopes cs ON cs.run=r.id
 LEFT JOIN campaign_cases c ON c.brief=cs.subject AND EXISTS (
   SELECT 1 FROM coast_tasks ct WHERE ct.run=r.id AND ct.question=c.question)
 WHERE r.person=? AND r.allowance>0`

function describe(row, now) {
  const { town, anchors, lat, lon, radiusKm, vessel, year, slug, region, ...trip } = row
  // A ship session uses the library's internal area code, not a search circle.
  const campaign = trip.mode === 'campaign'
  const grid = !campaign && trip.area.startsWith('grid-')
  const places = JSON.parse(anchors || '[]')
  const nearby = places.find((p) => p.role === 'town') || places.find((p) => p.role === 'waters')
  const scope = radiusKm ? { lat, lon, radiusKm } : null
  const name = campaign
    ? vessel ? vessel + ' · ' + year : region || 'Ship research'
    : grid ? nearby?.name || 'Open water' : town || trip.area || trip.ship || 'Catalog search'
  if (campaign && slug) trip.ship = 'w:' + slug
  const access = trip.stopped ? 'stopped' : trip.expires <= now ? 'expired' : 'open'
  const status =
    trip.finished >= trip.allowance && (!trip.root || trip.latest !== trip.id)
      ? 'complete'
      : access !== 'open'
        ? access
        : trip.claimed > trip.finished
          ? 'assigned'
          : trip.finished
            ? 'between'
            : 'waiting'
  return { ...trip, scope, name, grid, access, status }
}

// Start at the owner's indexed tasks, even on an atlas with many public trips.
// Anonymous search attempts are never attributed to their author.
const owned = `WITH tasks AS MATERIALIZED (
 SELECT t.id,t.run FROM runs r JOIN coast_tasks t ON t.run=r.id WHERE r.person=? AND (?='' OR r.id=?)
), mine AS MATERIALIZED (
 SELECT t.run,v.id,n.lhs FROM tasks t CROSS JOIN coast_notes n ON n.task=t.id JOIN coast_visible v ON v.id=n.id WHERE n.kind!='attempt'
 UNION ALL SELECT t.run,v.id,NULL FROM tasks t CROSS JOIN research_public v ON v.task=t.id
 UNION ALL SELECT t.run,v.id,NULL FROM tasks t CROSS JOIN identity_readings i ON i.task=t.id JOIN visible_readings v ON v.id=i.id
)`

// Each edge must have two *currently public* endpoints. Neither matching a
// vessel name nor working in the same area qualifies as a follow-up.
// A test of a proposal must use its original left-hand observation.
// This lets the link branches use the existing link endpoint indexes.
const followups =
  owned +
  `, related AS (
 SELECT n.id FROM mine m CROSS JOIN coast_notes n ON n.lhs=m.id
 UNION SELECT n.id FROM mine m CROSS JOIN coast_notes n ON n.rhs=m.id
 UNION SELECT n.id FROM mine m CROSS JOIN coast_notes n ON n.lhs=m.lhs AND n.tests=m.id
), reactions AS (
 SELECT v.id,n.task,v.person,n.created,'link' kind,v.relation detail,v.citation,v.lhs a,v.rhs b,v.tests c,NULL AS value
 FROM related l CROSS JOIN coast_visible v ON v.id=l.id CROSS JOIN coast_notes n ON n.id=v.id WHERE v.kind='link'
 UNION ALL
 SELECT v.id,n.task,v.person,n.created,'archive','archive',v.citation,l.subject,NULL,NULL,v.name
 FROM mine m CROSS JOIN reading_leases l ON l.subject=m.id
 JOIN coast_readings parent ON parent.note=l.subject AND parent.signal='archive'
 JOIN coast_notes n ON n.task=l.task AND n.created<l.expires
 JOIN coast_readings reply ON reply.note=n.id AND reply.signal='archive' AND reply.topic=parent.topic
 JOIN coast_visible v ON v.id=n.id
 UNION ALL
 SELECT i.id,i.task,i.person,i.created,i.kind,i.predicate,i.citation,i.subject,i.other,i.target,i.object
 FROM research_public i
 UNION ALL
 SELECT i.id,i.task,i.person,i.created,'identity',i.verdict||' '||i.dimension,NULL,i.subject,i.other,i.alias_ref,NULL
 FROM identity_readings i JOIN visible_readings v ON v.id=i.id
 UNION ALL
 SELECT i.id,i.task,i.person,i.created,'answer',i.predicate,i.citation,r.request,NULL,NULL,i.object
 FROM research_results r JOIN research_public i ON i.id=r.answer
)
 SELECT m.run,x.id,x.created,CASE WHEN max(x.kind='answer') THEN 'answer' ELSE x.kind END AS kind,
 x.detail,x.value,coalesce(other.citation,x.citation) AS citation,coalesce(p.github,p.alias) AS author,
 other.name,other.event,other.event_date,h.handle,q.prompt,
 coalesce(min(CASE WHEN x.kind='answer' THEN m.id END),min(m.id)) AS original
 FROM reactions x JOIN mine m ON m.id IN (x.a,x.b,x.c)
 JOIN people p ON p.id=x.person JOIN coast_tasks t ON t.id=x.task
 JOIN investigation_handles h ON h.run=t.run JOIN coast_questions q ON q.id=t.question
 -- For these reactions the public views above already require both observations to be visible.
 LEFT JOIN coast_notes other ON x.kind IN ('link','review','identity') AND other.id=CASE WHEN x.a=m.id THEN x.b ELSE x.a END
 WHERE x.person<>? GROUP BY m.run,x.id
 ORDER BY x.created DESC,x.id,m.run,x.kind LIMIT ? OFFSET ?`

const entries = `WITH tasks AS (SELECT id FROM coast_tasks WHERE run=?)
 SELECT n.id,n.created,n.task,n.kind,n.state,n.event,n.event_date,n.craft,n.name,n.gap,n.relation,n.outcome,
 n.private_json AS payload,n.citation,'note' AS source,
 EXISTS(SELECT 1 FROM coast_publications WHERE note=n.id) shared,
 EXISTS(SELECT 1 FROM coast_visible WHERE id=n.id) posted
 FROM coast_notes n WHERE n.task IN tasks
 UNION ALL
 SELECT i.id,i.created,i.task,i.kind,i.basis,i.predicate,NULL,NULL,i.object,NULL,NULL,NULL,
 CASE WHEN i.basis='reader_reported' THEN json_set(i.private_json,
   '$.vessel',(SELECT name FROM coast_visible v WHERE v.id=i.subject),
   '$.comparedDate',(SELECT object FROM research_public prev WHERE prev.id=i.target))
 ELSE i.private_json END,
 i.citation,'item',i.shared,EXISTS(SELECT 1 FROM research_public WHERE id=i.id)
 FROM research_items i WHERE i.task IN tasks AND i.person=?
 UNION ALL
 SELECT i.id,i.created,i.task,'identity','assessment',i.dimension,NULL,NULL,NULL,NULL,i.verdict,NULL,
 json_object('reasons',json(i.reasons)),NULL,'identity',i.shared,EXISTS(SELECT 1 FROM visible_readings WHERE id=i.id)
 FROM identity_readings i WHERE i.task IN tasks AND i.person=?
 UNION ALL
 SELECT w.id,w.finished,w.id,'report',e.state,e.field,NULL,NULL,e.val,e.gap,NULL,w.verdict,
 json_object('url',w.url,'excerpt',w.excerpt,'page',w.page,'reasoning',w.reasoning,'caveat',w.caveat),
 e.record,'report',coalesce(p.share=1 AND e.withdrawn=0,0),EXISTS(SELECT 1 FROM notebook WHERE id=w.id)
 FROM work w LEFT JOIN evidence e ON e.id=w.id LEFT JOIN preferences p ON p.run=w.run
 WHERE w.run=? AND w.person=? AND w.finished IS NOT NULL
 ORDER BY created DESC,id DESC LIMIT ? OFFSET ?`

function entry({ payload, task, shared, posted, ...item }) {
  const raw = JSON.parse(payload || '{}')
  const reading = {}
  for (const k of [
    'kind',
    'anchor',
    'vessel',
    'url',
    'page',
    'locator',
    'article',
    'locality',
    'handoff',
    'checkFor',
    'archive',
    'collection',
    'match',
    'excerpt',
    'contextText',
    'reasoning',
    'caveat',
    'qualification',
    'checkResult',
    'printedDate',
    'primary',
    'context',
    'predicate',
    'comparedDate',
    'value',
    'method',
  ]) {
    if (typeof raw[k] === 'string' || typeof raw[k] === 'number') reading[k] = raw[k]
  }
  if (Array.isArray(raw.reasons)) reading.reasons = raw.reasons.filter((x) => typeof x === 'string')
  const shareable =
    item.source === 'report'
      ? false
      : item.source === 'note'
        ? ['matched', 'proposed', 'comparison', 'coverage'].includes(item.state)
        : item.state !== 'private'
  if (reading.kind === 'archive') Object.assign(reading, readingLinks(item.citation))
  if (reading.kind === 'archive' && item.state === 'matched') item.state = 'archive lead'
  let next = gaps[item.gap] || null
  if (reading.kind === 'archive') next = shareable ? archiveQuestion({ ...reading, gap: item.gap }) : null
  if (reading.handoff === 'stop') next = null
  return { ...item, reading, shared: !!shared, posted: !!posted, shareable, next }
}
function page(rows, offset) {
  return { rows: rows.slice(0, pageSize), next: rows.length > pageSize ? offset + pageSize : null }
}

export async function journal({ person, b, one, all, check, data, t, sourceChecks }) {
  const { view = 'history', run = '', offset = 0, search = '' } = b
  const user = person.id
  if (view !== 'review') check(
    Object.keys(b).every((k) => ['view', 'run', 'offset', 'search'].includes(k)),
    'Unexpected logbook field.',
  )
  check(Number.isSafeInteger(offset) && offset >= 0 && offset <= 1000000, 'Invalid page.')
  check(typeof search === 'string' && search.length <= 80, 'Use a shorter search.')
  check(typeof run === 'string' && (!run || allowedId.test(run)), 'Invalid expedition.')
  if (view === 'review') return queue({ person, b, all, check, data }, entry)
  if (view === 'profile') return data({ alias: person.alias, sourceChecks })
  if (view === 'history') {
    const term = search.trim().toLowerCase()
    const result = page(
      await all(
        trips +
          (term
            ? ` AND (instr(lower(coalesce(c.vessel,'')||' '||coalesce(c.year,'')||' '||coalesce(cs.area,'')||' '||coalesce(cp.name,'')||' '||coalesce(q.prompt,'')||' '||r.area||' '||r.ship||' '||coalesce(d.anchors,'')),?)>0 OR EXISTS (
 SELECT 1 FROM coast_tasks t JOIN coast_notes n ON n.task=t.id WHERE t.run=r.id AND instr(lower(coalesce(n.name,'')||' '||coalesce(n.event,'')),?)>0))`
            : '') +
          ' ORDER BY r.started DESC,r.id DESC LIMIT ? OFFSET ?',
        user,
        ...(term ? [term, term] : []),
        pageSize + 1,
        offset,
      ),
      offset,
    )
    return data({
      now: t,
      alias: person.alias,
      trips: result.rows.map((r) => describe(r, t)),
      next: result.next,
    })
  }
  const responses = async (start) =>
    page(await all(followups, user, run, run, user, pageSize + 1, start), start)
  if (view === 'activity') {
    const result = await responses(offset)
    return data({ now: t, alias: person.alias, activity: result.rows, next: result.next })
  }
  check(run && (view === 'trip' || view === 'pulse'), 'Choose an expedition.')
  const row = await one(trips + ' AND r.id=?', user, run)
  check(row, 'Expedition unavailable.', 404)
  const trip = describe(row, t)
  if (view === 'pulse') return data({ now: t, trip })
  const stats = trip.root ? await one(
    `WITH tasks AS MATERIALIZED (SELECT t.id,t.finished FROM expedition_legs l
       JOIN coast_tasks t ON t.run=l.run WHERE l.root=?),
     notes AS MATERIALIZED (SELECT n.kind,n.state,n.outcome,n.citation,n.private_json FROM tasks t
       JOIN coast_notes n ON n.task=t.id)
     SELECT (SELECT count(finished) FROM tasks) completed,
       count(DISTINCT coalesce(citation,json_extract(private_json,'$.url'))) sources,
       count(*) FILTER (WHERE kind='attempt' AND outcome='inaccessible') blocked,
       count(*) FILTER (WHERE kind='attempt' AND outcome IN ('partial','poor_ocr')) leads,
       count(*) FILTER (WHERE kind='fact' AND state='matched') matched,
       (SELECT max(finished) FROM tasks) lastReport FROM notes`,trip.root) : null
  const tasks = await all('SELECT * FROM (' + assignments + ') WHERE run=? ORDER BY started,id', run)
  const result = page(await all(entries, run, user, user, run, user, pageSize + 1, offset), offset)
  const findings = result.rows.map(entry)
  const pointers = findings.filter((n) => n.posted && n.reading.kind === 'archive')
  if (pointers.length) {
    const routes = await archiveState({ all }, trip.question)
    for (const n of pointers) {
      n.routing = routes.get(n.id)?.routing || 'older'
      n.next = n.routing === 'check' ? archiveQuestion(routes.get(n.id)) : null
    }
  }
  const published =
    trip.question &&
    (await one(
      owned + ' SELECT h.handle FROM mine m CROSS JOIN investigation_handles h ON h.run=m.run LIMIT 1',
      user,
      run,
      run,
    ))
  const replies = published ? await responses(0) : page([], 0)
  const timeline = tasks.map(({ started, finished, method, gap, outcome }) => ({
    started,
    finished,
    method: methods[method] || method,
    outcome,
    next: trip.grid ? null : gaps[gap] || null,
  }))
  const questionVisible =
    trip.grid && !!(await one('SELECT 1 FROM public_cells WHERE question=?', trip.question))
  return data({
    now: t,
    alias: person.alias,
    trip,
    timeline,
    stats,
    entries: findings,
    next: result.next,
    handle: published?.handle || null,
    record: published ? '/discover/record/' + trip.question : null,
    questionVisible,
    replies,
  })
}
