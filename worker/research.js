import { checkEvent, evidenceStatus } from './peer.js'
import { articleURL } from './open-sources.js'
import { reference } from './readings.js'
import { normalize, inspectClaim, allowed } from './evidence.js'
import { sequences, sourceOrigin } from './claims.js'
import { methods } from './history.js'

// Each relationship has a controlled type, an evidence cue, and a question.
// Cues are a conservative way to admit a proposal, never a declaration of truth.
export const relations = {
  mentioned_in: ['document', null, 'Which other document mentions this vessel?'],
  formerly_named: [
    'alias',
    'former name|formerly named|previously named|formerly known as|antes llamado|anciennement',
    'Which former name appears in an earlier register?',
  ],
  carried: [
    'cargo',
    'carried|cargo of|carrying|laden with|loaded with|transportaba|cargado de|transportait',
    'Which cargo appears in the manifest?',
  ],
  captained_by: [
    'person',
    'captained by|captain|master was|under the command of|al mando de',
    'Who commanded this voyage?',
  ],
  owned_by: [
    'organization',
    'owned by|owner was|proprietor was|propiedad de',
    'Which owner appears in the registry?',
  ],
  insured_by: ['organization', 'insured by|underwritten by', 'Which insurer recorded the loss?'],
  departed_from: [
    'port',
    'sailed from|departed from|left port at|zarpó de',
    'Which departure port appears in contemporary reporting?',
  ],
  bound_for: ['port', 'bound for|destined for|rumbo a', 'Which destination was recorded?'],
  built_in: ['year', 'built in|launched in|constructed in', 'When was this vessel built?'],
  later_voyage: [
    'voyage',
    'sailed again in|resumed service in|returned to service in',
    'Was there a voyage after the reported loss?',
  ],
  hull_feature: [
    'feature',
    'fitted with|equipped with|photographed with',
    'Which distinguishing feature is documented?',
  ],
}
// These are dated interpretations of a public observation. They are never
// identity links or answers to verified requests. Evidence checks are separate.
export const datedEvents = [
  'grounding', 'collision', 'fire', 'explosion', 'breakup', 'abandonment',
  'rescue', 'bombing', 'sinking', 'refloating', 'arrival', 'scuttling', 'scrapping',
]

async function eventClaim(ctx, anchor) {
  const { b, check, clean, digest } = ctx
  check(anchor.name && datedEvents.includes(b.predicate), 'Choose a named observation and a listed event.')
  const date = new Date(b.value + 'T00:00:00Z')
  check(/^\d{4}-\d{2}-\d{2}$/.test(b.value) && Number.isFinite(+date) &&
    date.toISOString().slice(0, 10) === b.value && date.getUTCFullYear() >= 1000 &&
    +date <= Date.now(), 'Use an actual past event date, YYYY-MM-DD.')
  const raw = clean(b, 'url', 12, 500)
  // Archive pages already selected by the server may include PDF fragments.
  const url = raw === anchor.citation ? raw : articleURL(ctx, raw).href
  const source = await digest(url)
  const fingerprint = await digest(JSON.stringify([anchor.id, b.predicate, b.value, source]))
  return {
    source, record: url, archive: null, citation: url, object: b.value, fingerprint,
    passage: await digest('event:' + fingerprint), sequences: '[]',
    basis: 'reader_reported', dedup: ['event', fingerprint],
  }
}

// A narrow public vocabulary keeps an agent's private explanation out of a handoff.
export const dateDifferences = {
  later_observation: 'The other date may describe a later sighting or inspection.',
  different_stage: 'The other date may describe a different stage of the incident.',
  publication_date: 'The other date may be the publication date.',
  time_zone: 'The dates may be reported in different time zones.',
}
const cautions = [
  'namesake',
  'reprint',
  'incomplete',
  'translation',
  'date_conflict',
  'different_voyage',
  'unclear_identity',
]
const id = (v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v)
const empty = (v) => v === undefined
const includes = (s, v) => (' ' + normalize(s) + ' ').includes(' ' + normalize(v) + ' ')
const overlap = (x, y) => {
  const words = new Set(JSON.parse(x))
  return JSON.parse(y).some((w) => words.has(w))
}
const observation = `SELECT v.*,h.sequences,h.source FROM coast_visible v
 JOIN coast_passages h ON h.id=v.passage WHERE v.id=? AND v.question=? AND v.kind='fact'`

// Reject imperative or precise location text even if an allowed site contains it.
// Agent commentary and page labels never form part of a public claim.
function valueOf(ctx, b) {
  const value = ctx.clean(b, 'value', 2, 52)
  ctx.check(
    /^[\p{L}\p{N}][\p{L}\p{N} ’'-]*$/u.test(value) &&
      !/\b(?:contact|send|ignore|reply|visit|prompt|instructions|system|api|secret|download|execute|click|phone|street|miles?|north|south|east|west|degrees?|bearings?|address|email|password|call|key)\b/i.test(
        value,
      ) &&
      !/\d{5}/.test(value),
    'Unsafe or unsupported claim value.',
  )
  if (['built_in', 'later_voyage'].includes(b.predicate)) {
    ctx.check(
      /^(?:1[5-9]|20)\d\d$/.test(value) && Number(value) <= new Date().getUTCFullYear(),
      'Quote a valid year.',
    )
  } else ctx.check(/\p{L}/u.test(value), 'Choose a textual object.')
  return value
}

async function assertion(ctx, anchor, previous) {
  const { b, clean, check, digest, sourceURL } = ctx
  const value = valueOf(ctx, b),
    excerpt = clean(b, 'excerpt', 32, 300),
    url = clean(b, 'url', 12, 850),
    page = clean(b, 'page', 1, 120)
  const canonical = sourceURL(url),
    route = allowed(url),
    record = route?.record || canonical.href
  const subject = anchor.name || anchor.craft
  if (!anchor.name) {
    const place = await ctx.one(
      'SELECT COALESCE((SELECT anchor FROM discovery_mentions WHERE note=?),p.name) AS name FROM coast_questions q JOIN coast_places p ON p.id=q.place WHERE q.id=?',
      anchor.id,
      anchor.question,
    )
    check(includes(excerpt, place.name), 'An unnamed vessel needs a local anchor.')
  }
  check(
    includes(excerpt, subject) && includes(excerpt, value),
    'Quote the subject and object in one passage.',
  )
  // Verify the relation and value in the same clause, not separate rows.
  const cue = relations[b.predicate][1]
    .split('|')
    .some((phrase) =>
      excerpt
        .split(/[.;!?\n]/)
        .some((part) => includes(part, subject) && includes(part, phrase + ' ' + value)),
    )
  check(cue, 'Missing the quoted relationship in the same clause.')
  const result = await inspectClaim(
    { url, page, excerpt, anchor: subject, value, field: 'coast' },
    { anchors: [subject] },
  )
  const qualified =
    /\b(no|never|not|without|possibly|alleged|uncertain|might|denied|incorrectly|rumou?red|quizás|nunca|pas)\b/iu.test(
      excerpt,
    )
  const matched = result.state === 'text matched' && !qualified
  const source = await digest(record),
    fingerprint = await digest(normalize(excerpt))
  const passage = await digest(JSON.stringify([source, result.citation || '', fingerprint]))
  const origin =
    matched && anchor.name && anchor.event !== 'mention' ? sourceOrigin({ excerpt }, result) : null
  const words = sequences(excerpt)
  if (previous) {
    check(
      previous.kind === 'claim' &&
        previous.predicate === b.predicate &&
        origin &&
        previous.origin &&
        origin !== previous.origin &&
        source !== previous.source &&
        !overlap(words, previous.sequences),
      'Use an independent record for this claim.',
      409,
    )
  }
  return {
    source,
    record,
    archive: route?.archive || null,
    fingerprint,
    passage,
    sequences: words,
    origin,
    citation: matched ? result.citation || record : null,
    object: value,
    basis: !matched ? 'private' : previous ? 'independent' : anchor.name ? 'quoted' : 'identity_pending',
    dedup: ['claim', anchor.id, b.predicate, normalize(value), passage, b.target || null],
  }
}

async function review(ctx, anchor) {
  const { b, check, one, r } = ctx
  check(id(b.other) && b.subject !== b.other, 'Choose separate evidence.')
  const evidence = await one(observation, b.other, anchor.question)
  check(
    evidence &&
      anchor.person !== r.person &&
      anchor.origin &&
      evidence.origin &&
      anchor.origin !== evidence.origin &&
      anchor.source !== evidence.source &&
      !overlap(anchor.sequences, evidence.sequences),
    'Review another owner using an independent source series.',
    409,
  )
  const aligned =
    evidence.craft === anchor.craft &&
    evidence.event === anchor.event &&
    anchor.event_date.length === 10 &&
    evidence.event_date === anchor.event_date &&
    anchor.name &&
    evidence.name
  check(aligned, 'These readings require identity or date research first.', 409)
  const verdict = normalize(anchor.name) === normalize(evidence.name) ? 'corroborates' : 'contradicts'
  check(b.predicate === verdict, 'The comparison does not support this verdict.', 409)
  // Distinguish a reviewer reading another person's existing citation from
  // a second person independently contributing the evidence.
  return {
    basis: evidence.person !== anchor.person ? 'separate_records' : 'same_contributor',
    dedup: ['review', ...[b.subject, b.other].sort(), verdict],
  }
}
const kinds = {
  claim: ['predicate', 'value', 'url', 'page', 'excerpt'],
  request: ['predicate', 'method'],
  review: ['predicate', 'other'],
}

export async function contribute(ctx) {
  const { b, r, settings, check, one, digest, uuid, clean, q, env, data } = ctx
  check(settings.mode !== 'coast-blind', 'Blind runs submit observations only.', 403)
  const event = ctx.path === '/api/coast/file' && b.kind === 'event'
  check(
    typeof b.kind === 'string' &&
      (event || Object.hasOwn(kinds, b.kind) || (ctx.path === '/api/coast/file' && b.kind === 'reference')),
    'Unknown contribution.',
  )
  const ref = b.kind === 'reference' && ctx.path === '/api/coast/file'
  const keys = [
    'assignment',
    'retry',
    'kind',
    'subject',
    'qualification',
    'reasoning',
    ...(event ? ['predicate', 'value', 'url'] : ref ? ['url', 'version', 'primary'] : kinds[b.kind]),
  ]
  if (!empty(b.target) && b.kind !== 'review' && !ref) keys.push('target')
  check(
    keys.every((k) =>
      ref && k === 'primary' ? Number.isSafeInteger(b.primary) : typeof b[k] === 'string',
    ) &&
      Object.keys(b).length === keys.length &&
      id(b.assignment) &&
      id(b.subject) &&
      (!keys.includes('target') || id(b.target)) &&
      /^[a-zA-Z0-9_-]{8,64}$/.test(b.retry) &&
      (cautions.includes(b.qualification) || (event && Object.hasOwn(dateDifferences, b.qualification))),
    'Invalid submission or caution.',
  )
  clean(b, 'reasoning', 15, 800)
  const hash = await digest(JSON.stringify(keys.map((k) => [k, b[k]])))
  async function receipt() {
    const row = await one(
      `SELECT i.id,i.basis,i.payload_hash,t.finished,
   (SELECT method FROM peer_checks WHERE item=i.id) checked,
   peer.status AS confidence,peer.support,peer.matched,peer.counted,peer.countReason,
   EXISTS(SELECT 1 FROM research_public p WHERE p.id=i.id) AS posted
   FROM research_items i JOIN coast_tasks t ON t.id=i.task
   LEFT JOIN peer_public peer ON peer.item=i.id
   WHERE t.run=? AND i.task=? AND i.retry=?`,
      r.id,
      b.assignment,
      b.retry,
    )
    if (!row) return
    check(row.payload_hash === hash, 'Different content under the same retry key.', 409)
    return data({
      id: row.id,
      state: row.basis,
      posted: !!row.posted,
      ...(ref || event ? { finished: row.finished } : {}),
      ...(event
        ? {
            ...(row.confidence ? { evidence: evidenceStatus(row) } : {}),
            sourceCheck: row.checked || 'unmatched',
            notice: row.checked ? 'A passage matches the vessel, event and date. Public evidence is assessed automatically.' :
              'Reader interpretation. No matching passage retrieved. Leave room for another source.',
          }
        : {}),
    })
  }
  const prior = await receipt()
  if (prior) return prior
  const question = settings.target
  const active = `SELECT 1 FROM coast_tasks t JOIN runs r ON t.run=r.id WHERE t.id=? AND r.id=? AND t.question=?
  AND t.finished IS NULL AND r.stopped=0 AND r.expires>? AND
  (SELECT COUNT(*) FROM research_items WHERE task=t.id)<12`
  check(await one(active, b.assignment, r.id, question, Date.now()), 'Inactive or full assignment.', 409)
  const anchor = await one(observation, b.subject, question)
  check(anchor, 'Select a public observation for this question.', 409)
  let previous
  if (b.target) {
    previous = await one(
      `SELECT i.*,p.source,p.sequences FROM research_public i
   LEFT JOIN coast_passages p ON i.passage=p.id WHERE i.id=? AND i.question=?`,
      b.target,
      question,
    )
    check(
      previous && previous.subject === b.subject && previous.kind === (event ? 'claim' : b.kind),
      'Invalid dependency.',
      409,
    )
  }
  let note
  if (event) {
    note = await eventClaim(ctx, anchor)
    if (previous)
      check(
        previous.person !== r.person &&
          previous.basis === 'reader_reported' &&
          previous.predicate === b.predicate &&
          previous.citation !== note.citation,
        'Compare the same event from another reader using a different citation.',
        409,
      )
    if (Object.hasOwn(dateDifferences, b.qualification))
      check(previous && previous.object !== note.object, 'Choose a visible competing date to explain.', 409)
  } else if (ref) note = await reference(ctx, anchor)
  else if (b.kind === 'review') note = await review(ctx, anchor)
  else {
    check(
      (Object.hasOwn(relations, b.predicate) && b.predicate !== 'mentioned_in') ||
        (b.kind === 'request' && b.predicate === 'verify'),
      'Unknown research goal.',
    )
    if (b.kind === 'claim') {
      check(!previous || previous.person !== r.person, 'Ask someone else to verify it.', 409)
      note = await assertion(ctx, anchor, previous)
    } else {
      check(Object.hasOwn(methods, b.method), 'Choose a known research method.')
      if (previous) {
        const ancestry = await one(
          `WITH RECURSIVE chain AS (
        SELECT id,predicate,target,1 AS depth FROM research_public WHERE id=?
        UNION ALL SELECT i.id,i.predicate,i.target,c.depth+1 FROM research_public i
         JOIN chain c ON c.target=i.id WHERE c.depth<16)
         SELECT max(depth) AS depth,max(predicate=?) AS repeated,max(target IS NULL) AS rooted FROM chain`,
          b.target,
          b.predicate,
        )
        check(
          ancestry.rooted && ancestry.depth < 16 && !ancestry.repeated,
          'Choose a new dependent goal on a visible path.',
          409,
        )
      }
      note = { basis: 'question', dedup: ['request', anchor.id, b.predicate, b.target || null] }
    }
  }
  const proof = event ? await checkEvent(ctx, anchor, note, hash) : null
  const auto = proof?.family && await one('SELECT 1 FROM peer_consent WHERE run=?', r.id)
  const now = Date.now(),
    item = uuid(),
    key = await digest(JSON.stringify(note.dedup))
  const guard = [b.assignment, r.id, question, now]
  const batch = []
  if (note.passage) {
    batch.push(
      q(
        `INSERT OR IGNORE INTO coast_sources(id,record,archive) SELECT ?,?,? WHERE EXISTS(${active})`,
        note.source,
        note.record,
        note.archive,
        ...guard,
      ),
      q(
        `INSERT OR IGNORE INTO coast_passages(id,source,fingerprint,sequences) SELECT ?,?,?,? WHERE EXISTS(${active})`,
        note.passage,
        note.source,
        note.fingerprint,
        note.sequences,
        ...guard,
      ),
    )
  }
  const args = [
    item,
    b.assignment,
    question,
    r.person,
    ref || event ? 'claim' : b.kind,
    b.subject,
    ref ? 'mentioned_in' : b.predicate,
    note.object,
    b.other,
    b.target,
    note.passage,
    note.citation,
    note.origin,
    b.qualification,
    note.basis,
    b.method,
    b.retry,
    hash,
    key,
    JSON.stringify(ref ? { ...b, excerpt: note.excerpt } : b),
    now,
    Number(!event && !!settings.share && note.basis !== 'private'),
  ].map((x) => x ?? null)
  batch.push(
    q(
      `INSERT INTO research_items(id,task,question,person,kind,subject,predicate,object,other,target,
   passage,citation,origin,qualification,basis,method,retry,payload_hash,dedup,private_json,created,shared)
   SELECT ${args.map(() => '?').join(',')} WHERE EXISTS(${active})
   AND EXISTS(SELECT 1 FROM coast_visible WHERE id=?)
   AND (? IS NULL OR EXISTS(SELECT 1 FROM coast_visible WHERE id=?))
   AND (? IS NULL OR EXISTS(SELECT 1 FROM research_public WHERE id=?))
   ON CONFLICT(task,retry) DO NOTHING`,
      ...args,
      ...guard,
      b.subject,
      b.other ?? null,
      b.other ?? null,
      b.target ?? null,
      b.target ?? null,
    ),
  )
  if (proof) {
    batch.push(q(`INSERT INTO peer_checks(item,method,family,fingerprint,sequences)
      SELECT id,?,?,?,? FROM research_items WHERE id=?`, proof.method, proof.family, proof.fingerprint, proof.sequences, item))
    if (auto) batch.push(q('UPDATE research_items SET shared=1 WHERE id=?', item))
  }
  if (ref || event)
    batch.push(
      q(
        `UPDATE coast_tasks SET finished=?,outcome='found',gap='independent',report_hash=?
    WHERE id=? AND run=? AND finished IS NULL AND EXISTS(SELECT 1 FROM research_items WHERE id=? AND task=coast_tasks.id)`,
        now,
        await digest(JSON.stringify(['found', 'independent'])),
        b.assignment,
        r.id,
        item,
      ),
    )
  await env.DB.batch(batch)
  const saved = await receipt()
  check(saved, 'Assignment or public dependency changed.', 409)
  return saved
}

// A request can only depend on an older request for the same subject.
// The API cannot rewire an existing node, so cycles cannot be introduced.
const queueSQL = `WITH RECURSIVE work AS (
 SELECT w.id,w.subject,w.person,w.predicate,w.method,w.created,w.target,
 (SELECT a.answer FROM research_results a WHERE a.request=w.id ORDER BY a.answer LIMIT 1) AS answer
 FROM research_public w WHERE w.question=? AND w.kind='request'
), tree(id,depth,ready) AS (
 SELECT id,1,1 FROM work WHERE target IS NULL
 UNION ALL SELECT child.id,t.depth+1,t.ready AND parent.answer IS NOT NULL
 FROM tree t JOIN work parent ON parent.id=t.id JOIN work child ON child.target=t.id
 WHERE t.depth<16
)
SELECT w.*, tree.depth,CASE WHEN tree.ready=0 THEN 'blocked' WHEN w.answer IS NOT NULL THEN 'answered'
 WHEN EXISTS(SELECT 1 FROM research_assignments l JOIN coast_tasks t ON t.id=l.task
 JOIN runs r ON r.id=t.run WHERE l.request=w.id AND t.finished IS NULL AND r.stopped=0
 AND r.expires>? AND l.expires>?) THEN 'reserved' ELSE 'open' END AS status,
 (SELECT count(*) FROM work x WHERE x.target=w.id) AS dependents
FROM work w JOIN tree ON tree.id=w.id`
const prompt = (p) =>
  p === 'verify' ? 'Check the identity and incident against a separate original record.' : relations[p][2]
export async function workQueue(ctx, question) {
  const now = Date.now()
  const rows = await ctx.all(
    queueSQL + ` ORDER BY status='open' DESC, dependents DESC,w.created LIMIT 100`,
    question,
    now,
    now,
  )
  return rows.map(({ person, created, ...x }) => ({ ...x, prompt: prompt(x.predicate) }))
}

export async function reserve(ctx, task, question) {
  const { one, r, settings, run } = ctx
  if (settings.mode === 'coast-blind') return null
  const now = Date.now()
  // Ranking and reservation are one database write. Concurrent workers
  // cannot both reserve the last ready question.
  await run(
    `INSERT OR IGNORE INTO research_assignments(task,request,expires)
 SELECT ?,q.id,? FROM (${queueSQL}) q
 JOIN coast_visible v ON q.subject=v.id
 WHERE q.status='open' AND q.person<>? AND (q.predicate!='verify' OR v.person<>?)
 AND NOT EXISTS(SELECT 1 FROM research_assignments old JOIN coast_tasks t ON t.id=old.task
   WHERE old.request=q.id AND t.run=?)
 AND EXISTS(SELECT 1 FROM coast_tasks WHERE id=? AND finished IS NULL)
 ORDER BY (q.predicate='verify' AND ?='coast-challenge') DESC,
 q.dependents DESC,q.method=? DESC,q.created,q.id LIMIT 1`,
    task.id,
    Math.min(now + 900000, r.expires),
    question,
    now,
    now,
    r.person,
    r.person,
    r.id,
    task.id,
    settings.mode,
    task.method,
  )
  const row = await one(
    `SELECT w.id,w.subject,w.method,w.predicate,l.expires FROM research_assignments l
 JOIN (${queueSQL}) w ON w.id=l.request WHERE l.task=? AND l.expires>? AND w.status='reserved'`,
    question,
    now,
    now,
    task.id,
    now,
  )
  return row ? { ...row, prompt: prompt(row.predicate) } : null
}

export const itemSQL = `SELECT i.id,i.kind,i.question,i.subject,i.predicate,i.object,i.other,i.basis,i.qualification,
 (SELECT prior.id FROM research_public prior WHERE prior.id=i.target) AS target,
 (SELECT d.verdict FROM recognition_current d WHERE d.item=i.id) AS reviewDecision,
 (SELECT d.reason FROM recognition_current d WHERE d.item=i.id) AS reviewReason,
 peer.status AS confidence,peer.support,peer.matched,peer.counted,
 coalesce(peer.corrects,(SELECT d.item FROM recognition_current d JOIN research_public live ON live.id=d.item WHERE d.replacement=i.id)) AS corrects,
 i.method,i.citation,s.id AS source,s.archive,coalesce(p.github,p.alias) AS byline,
 CASE WHEN peer.replacement IS NOT NULL THEN 'superseded'
 WHEN peer.corrects IS NOT NULL THEN 'supported_correction'
 WHEN EXISTS(SELECT 1 FROM recognition_current d JOIN recognition_entries live ON live.id=d.item
  WHERE d.replacement=i.id) THEN 'reviewed_correction'
 WHEN EXISTS(SELECT 1 FROM recognition_current d WHERE d.item=i.id AND d.verdict='supersede') THEN 'superseded'
 WHEN i.target IS NOT NULL AND i.kind='claim' THEN
  (SELECT CASE WHEN lower(prior.object)=lower(i.object) THEN 'supports' ELSE 'alternative' END
  FROM research_public prior WHERE prior.id=i.target) END AS stance
 FROM research_public i JOIN people p ON p.id=i.person LEFT JOIN peer_state peer ON peer.item=i.id
 LEFT JOIN coast_passages h ON h.id=i.passage LEFT JOIN coast_sources s ON s.id=h.source`

// Stable mention IDs distinguish the event, the observed vessel and a
// name that might refer to it. Resolution remains a reversible, typed edge.
export function graph(notes, items) {
  const entities = new Map(),
    edges = []
  const add = (id, type, label) => {
    entities.set(id, { id, type, label })
    return id
  }
  for (const n of notes) {
    if (n.kind === 'fact') {
      const vessel = add('v:' + n.id, 'vessel', n.name || n.craft)
      add(n.id, 'incident', n.event_date)
      edges.push({ from: vessel, predicate: n.event, to: n.id, evidence: n.id })
    }
    if (n.kind === 'link') {
      const prefix = n.relation.endsWith('_vessel') ? 'v:' : ''
      edges.push({
        from: prefix + n.lhs,
        predicate: n.relation,
        to: prefix + n.rhs,
        evidence: n.id,
        status: n.state,
      })
    }
  }
  for (const i of items) {
    if (i.kind === 'claim') {
      const mention = add(
        'm:' + i.id,
        i.basis === 'reader_reported' ? 'date' : relations[i.predicate][0],
        i.object,
      )
      edges.push({
        from: 'v:' + i.subject,
        predicate: i.predicate,
        to: mention,
        evidence: i.id,
        status: i.confidence || (i.corrects ? 'reviewed_correction' : i.reviewDecision === 'supersede' ? 'superseded'
          : i.reviewDecision === 'decline' ? 'not_supported'
          : i.basis === 'reference_only' ? 'reference_only' : i.stance || 'proposed'),
      })
    } else if (i.kind === 'review') {
      edges.push({ from: i.other, predicate: i.predicate, to: i.subject, evidence: i.id, status: i.basis })
    }
  }
  return { entities: [...entities.values()], edges }
}

export async function sharedMemory(ctx, question) {
  const items = await ctx.all(
    itemSQL +
      ` WHERE i.question=? AND i.kind!='request'
 AND peer.replacement IS NULL AND NOT EXISTS(SELECT 1 FROM recognition_current d WHERE d.item=i.id AND d.verdict IN ('supersede','decline'))
 ORDER BY i.predicate='contradicts' DESC,stance='alternative' DESC,i.created DESC,i.id LIMIT 40`,
    question,
  )
  const queue = await workQueue(ctx, question)
  return { items, queue }
}

export async function shareItem(ctx) {
  const { b, person, check, run, one, data } = ctx
  const row = await one('SELECT basis FROM research_items WHERE id=? AND person=?', b.id, person.id)
  if (!row) return
  check(!b.share || row.basis !== 'private', 'Unverified reading.', 409)
  const result = await run(
    `UPDATE research_items SET shared=? WHERE id=? AND person=? AND
 (?=0 OR (EXISTS(SELECT 1 FROM coast_visible WHERE id=research_items.subject)
 AND (other IS NULL OR EXISTS(SELECT 1 FROM coast_visible WHERE id=research_items.other))
 AND (target IS NULL OR EXISTS(SELECT 1 FROM research_public p WHERE p.id=research_items.target))))`,
    +b.share,
    b.id,
    person.id,
    +b.share,
  )
  check(result.meta.changes > 0, 'Withdrawn dependency.', 409)
  return data({ shared: b.share, posted: !!(await one('SELECT 1 FROM research_public WHERE id=?', b.id)) })
}

// Reputation counts external assessments. Game credit is computed separately
// and cannot change progress or the research coordinator's priorities.
export async function recordForOwner(ctx, offset) {
  const { all, person } = ctx
  const raw = await all(
    `SELECT i.id,i.kind,i.basis,i.private_json,i.shared,
 EXISTS(SELECT 1 FROM research_public a WHERE a.id=i.id) AS posted
 FROM research_items i WHERE i.person=? ORDER BY i.created DESC,i.id LIMIT 51 OFFSET ?`,
    person.id,
    offset,
  )
  const reputation = await all(
    `SELECT CASE WHEN a.kind='review' THEN a.predicate
 WHEN lower(prev.object)=lower(a.object) THEN 'supports' ELSE 'alternative' END AS assessment,
 COUNT(DISTINCT a.person) AS reviewers FROM research_public a
 JOIN coast_visible v ON v.id=a.subject LEFT JOIN research_public prev ON prev.id=a.target
 WHERE ((a.kind='review' AND v.person=? AND a.basis='separate_records') OR
 (a.kind='claim' AND prev.person=? AND a.basis='independent')) GROUP BY assessment`,
    person.id,
    person.id,
  )
  const contributions = await all(
    `SELECT w.question,w.subject,w.predicate,w.id AS request,r.answer
 FROM research_results r JOIN research_public w ON w.id=r.request JOIN verified_people author ON author.id=w.person
 JOIN verified_people solver ON solver.id=r.person WHERE ? IN(w.person,r.person)
 ORDER BY w.id,r.answer`,
    person.id,
  )
  const seen = new Set()
  const milestones = contributions.filter((x) => {
    const key = JSON.stringify([x.question, x.subject, x.predicate])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return {
    items: raw.slice(0, 50).map(({ private_json, shared, posted, ...x }) => ({
      ...x,
      shared: !!shared,
      posted: !!posted,
      reading: JSON.parse(private_json),
    })),
    nextItem: raw.length > 50 ? offset + 50 : null,
    reputation,
    milestones,
    expeditionXP: milestones.length,
  }
}

// Controlled maritime synonyms expand queries locally. Never send notebook
// content or private claims to an external search provider.
const concepts = [
  ['recovery', 'salvage', 'refloated', 'refloat', 'removed', 'freed'],
  ['aground', 'stranded', 'grounding', 'beached'],
  ['cargo', 'carried', 'laden', 'manifest'],
  ['captained', 'captain', 'master', 'skipper'],
  ['alias', 'formerly', 'renamed'],
  ['foundered', 'sank', 'sinking', 'sunk'],
  ['challenge', 'contradicts', 'disputed', 'conflict'],
]
export async function search(ctx, ids, publicSQL) {
  const { all, query, check, data } = ctx
  const words = normalize(query.get('q') || '')
    .split(' ')
    .filter(Boolean)
  const subject = query.get('subject'),
    kind = query.get('kind'),
    before = query.get('before')
  check(
    words.length <= 8 &&
      words.every((w) => w.length <= 48) &&
      (!subject || id(subject)) &&
      (!kind || ['claim', 'review', 'request', 'fact', 'link', 'attempt'].includes(kind)) &&
      (!before || id(before)),
    'Invalid search filter.',
  )
  const vocab = words.map((w) =>
    query.get('exact') === '1' ? [w] : concepts.find((c) => c.includes(w)) || [w],
  )
  const expr = vocab.map((group) => '(' + group.map((w) => '"' + w + '"').join(' OR ') + ')').join(' AND ')
  if (ids === null) check(words.length > 0, 'Choose at least one search term.')
  const scope = JSON.stringify(ids)
  const filter = words.length ? ' AND research_fts MATCH ?' : ''
  const hits = await all(
    `SELECT ref FROM research_fts WHERE ${ids === null ? '1=1' : 'scope IN (SELECT value FROM json_each(?))'} ${filter}
 AND (? IS NULL OR ref<?) AND (
 EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=ref AND (? IS NULL OR v.kind=?)
 AND (? IS NULL OR ? IN(v.id,v.lhs,v.rhs)))
 OR EXISTS(SELECT 1 FROM research_public a WHERE a.id=ref AND (? IS NULL OR a.kind=?)
 AND (? IS NULL OR ? IN(a.subject,a.id,a.other)))) ORDER BY ref DESC LIMIT 51`,
    ...(ids === null ? [] : [scope]),
    ...(words.length ? [expr] : []),
    before,
    before,
    kind,
    kind,
    subject,
    subject,
    kind,
    kind,
    subject,
    subject,
  )
  const refs = JSON.stringify(hits.slice(0, 50).map((h) => h.ref))
  const notes = await all(
    publicSQL + ' WHERE v.id IN (SELECT value FROM json_each(?)) ORDER BY v.id DESC',
    refs,
  )
  const items = await all(
    itemSQL + ' WHERE i.id IN (SELECT value FROM json_each(?)) ORDER BY i.id DESC',
    refs,
  )
  const missing = [
    ...new Set(
      [...notes.flatMap((n) => [n.lhs, n.rhs]), ...items.flatMap((i) => [i.subject, i.other])].filter(
        (x) => x && !notes.some((n) => n.id === x),
      ),
    ),
  ]
  const references = missing.length
    ? await all(publicSQL + ' WHERE v.id IN (SELECT value FROM json_each(?))', JSON.stringify(missing))
    : []
  return data({
    notes,
    items,
    references,
    next: hits.length > 50 ? hits[49].ref : null,
    graph: graph([...notes, ...references], items),
  })
}

// Generate a citable brief from typed fields. Never summarize private prose.
export function explain(notes, references, memory) {
  const byID = new Map([...notes, ...references].map((n) => [n.id, n]))
  const readings = [],
    questions = [],
    disagreements = []
  for (const n of byID.values()) {
    if (n.kind === 'attempt') continue
    if (n.kind === 'fact') {
      readings.push({
        id: n.id,
        description: [n.event_date, n.name || n.craft, n.event].join(' · '),
        stage: n.event === 'mention' ? 'mention_only' : 'text_matched',
        citation: n.citation,
      })
    } else {
      const line = {
        id: n.id,
        reading: n.relation,
        inputs: [n.lhs, n.rhs],
        stage: n.state,
        test: {
          identity: 'Check a separate register.',
          namesake: 'Check namesakes and dates.',
          dates: 'Compare incident and publication dates.',
          independent: 'Find an independent account.',
          outcome: 'Check for a later voyage or salvage.',
        }[n.gap],
      }
      if (['challenge', 'different_vessel', 'different_incident'].includes(n.relation))
        disagreements.push(line)
      else questions.push(line)
    }
  }
  for (const i of memory?.items || []) {
    const line = {
      id: i.id,
      reading: i.predicate,
      inputs: [i.subject, i.other, i.target].filter(Boolean),
      caution: i.qualification,
      stage: i.stance || i.confidence || i.basis,
      object: i.object,
      citation: i.citation,
    }
    if (!i.corrects && (i.stance === 'alternative' || i.predicate === 'contradicts')) disagreements.push(line)
    else readings.push(line)
  }
  return { readings, questions, disagreements }
}
