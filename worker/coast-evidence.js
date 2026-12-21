import { allowed, inspectClaim, normalize } from './evidence.js'
import { sequences, sourceOrigin } from './claims.js'

// Public briefs never contain volunteer prose or a raw URL. Only a small,
// independently checked projection of the private reading can be shared.
export const gaps = {
  identity: 'Find an original record naming the vessel.',
  outcome: 'Check for removal, refloating or a later voyage.',
  dates: 'Distinguish incident, publication and recovery dates.',
  independent: 'Seek a different source series or an original log.',
  namesake: 'Check for another vessel or incident with similar details.',
}
const cues = {
  grounding: /\b(aground|grounded|grounding|stranded|beached|washed ashore)\b/,
  recovery: /\b(refloated|removed|towed away|freed)\b/,
  sinking: /\b(sank|sunk|foundered)\b/,
  collision: /\b(collided|collision)\b/,
  abandonment: /\b(abandoned|evacuated)\b/,
  missing: /\b(disappeared|vanished|missing|overdue)\b/,
  fire: /\b(burned|caught fire|ablaze)\b/,
  mention: null,
}
const months = 'january february march april may june july august september october november december'.split(
  ' ',
)
const monthWords = months.join('|')
const dayPattern = new RegExp(
  String.raw`\b(?:(\d{1,2}) (${monthWords})|(${monthWords})(?: (\d{1,2}))?) (\d{4})\b`,
  'g',
)

// Keep month precision. Never infer an exact date from a publication year.
export function readDate(text) {
  const dates = [...text.matchAll(dayPattern)]
  if (dates.length !== 1 || (text.match(/\b(?:1[5-9]|20)\d\d\b/g) || []).length !== 1) return
  const [, a, b, c, d, y] = dates[0]
  const m = months.indexOf(b || c),
    day = Number(a || d || 1)
  const date = new Date(Date.UTC(Number(y), m, day))
  if (date.getUTCMonth() !== m || date > new Date()) return
  return date.toISOString().slice(0, a || d ? 10 : 7)
}

export async function fact(ctx, task, b) {
  const { clean, check, sourceURL, digest } = ctx
  const url = clean(b, 'url', 12, 850),
    page = clean(b, 'page', 1, 120),
    excerpt = clean(b, 'excerpt', 32, 300)
  const canonical = sourceURL(url)
  check(craftTypes.includes(b.craft), 'Choose a vessel type from the brief.')
  check(Object.hasOwn(cues, b.event) && typeof b.event === 'string', 'Unknown incident type.')
  const text = normalize(excerpt)
  // A year-only mention is a lead. It carries no assertion about where
  // the incident happened and is ineligible for event comparison credit.
  const mention = b.event === 'mention'
  const years = text.match(/\b(?:1[5-9]|20)\d\d\b/g) || []
  const when = readDate(text) || (mention && years.length === 1 ? years[0] : null)
  check(
    when &&
      Number(when.slice(0, 4)) <= new Date().getUTCFullYear() &&
      Number(when.slice(0, 4)) >= task.first_year &&
      Number(when.slice(0, 4)) <= task.last_year,
    'Use one explicit month and year in the assigned period.',
  )
  const place = normalize(task.name)
  check(
    (task.unplaced && mention) ||
      ((' ' + text + ' ').includes(' ' + place + ' ') &&
        !(place === 'cocoa' && text.includes('cocoa beach'))),
    'Missing the assigned place.',
  )
  check(
    (' ' + text + ' ').includes(' ' + b.craft + ' ') && (mention || cues[b.event].test(text)),
    'Quote the craft and event together.',
  )
  check(
    (!task.focus_craft || task.focus_craft === b.craft) &&
      (!task.focus_month || when.startsWith(task.focus_month)),
    'Outside the assigned craft or month.',
  )
  // A text match is never permission to turn a negation into an event.
  // Ambiguous reporting locations stay with the contributor for review.
  const negated =
    /\b(never|no|not|denied|false|failed to|without|didn t|wasn t|couldn t|hadn t|unable to|unsuccessful)\b/.test(
      text,
    )
  const reporting =
    /\b(newspaper|newspapers|newsroom|journalist|correspondent|dateline|reported from|based in|registered in|published in|headquartered|resides in|resident of|bound for)\b/.test(
      text,
    )
  const qualified =
    /\b(might|possibly|uncertain|unconfirmed|believed|apparently|alleged|rumou?red|may (?!\d))\b/.test(text)
  // Extract a narrow name after an explicit label. Never accept a caller's
  // arbitrary string as public text. Generic descriptions remain unnamed.
  const named = new RegExp(
    `\\b${b.craft} (?:named|called) ([A-Z][A-Za-z'-]{2,24}(?: [A-Z][A-Za-z'-]{2,18})?)(?=[,.;]| [a-z]|$)`,
  ).exec(excerpt)?.[1]
  const name =
    named &&
    !/\b(token|key|prompt|ignore|contact|password|execute|system|send|instructions|visit|code|click)\b/i.test(
      named,
    )
      ? named
      : null
  if (task.unplaced) {
    check(mention && name, 'An unplaced reading requires an explicit vessel name.')
    task.name = name
  }
  const src = allowed(url)
  const result = await inspectClaim(
    { url, page, excerpt, anchor: task.name, value: b.craft, field: 'coast' },
    { anchors: [task.name] },
  )
  const matched = result.state === 'text matched' && (mention || (!negated && !reporting))
  const record = src?.record || canonical.href
  const source = await digest(record),
    fingerprint = await digest(text)
  const passage = await digest(JSON.stringify([source, result.citation || '', fingerprint]))
  const ambiguous = qualified || /\bunclear\b/.test(text)
  const origin =
    matched && !mention && !ambiguous && Object.values(cues).filter((x) => x?.test(text)).length === 1
      ? sourceOrigin({ excerpt }, result)
      : null
  return {
    source,
    record,
    archive: src?.archive || null,
    passage,
    fingerprint,
    sequences: sequences(excerpt),
    state: matched
      ? 'matched'
      : result.state !== 'text matched'
        ? result.state
        : negated
          ? 'negated event'
          : 'place role unclear',
    citation: matched ? result.citation || record : null,
    origin,
    event: b.event,
    when,
    craft: b.craft,
    name,
    dedup: ['fact', passage, b.event, b.craft],
  }
}

// A private run can draft links against its own checked, unpublished
// observations. Every publication still requires two public endpoints.
export const readableFacts = `SELECT n.id,t.question,n.name,n.origin,n.event,n.craft,n.event_date,n.passage,
 n.created FROM coast_notes n JOIN coast_tasks t ON n.task=t.id
 WHERE n.kind='fact' AND n.state='matched' AND n.id IN (?,?)
 AND ((t.run=? AND NOT EXISTS (SELECT 1 FROM coast_publications WHERE note=n.id))
 OR EXISTS (SELECT 1 FROM coast_visible v WHERE v.id=n.id))`

export async function connection(ctx, task, b) {
  const { check, all, clean } = ctx
  check(!task.blind, 'Blind sessions cannot see or create links.', 403)
  check(
    [
      'possible_match',
      'different_incident',
      'follow_up',
      'challenge',
      'same_vessel',
      'different_vessel',
    ].includes(b.relation),
    'Unknown relationship.',
  )
  check(
    [b.left, b.right].every((id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)) &&
      b.left !== b.right,
    'Choose two different observations.',
  )
  clean(b, 'caveat', 12, 400)
  const rows = await all(
    `SELECT v.*,p.source,p.sequences FROM (${readableFacts}) v
    JOIN coast_passages p ON p.id=v.passage`,
    b.left,
    b.right,
    ctx.settings.share ? null : ctx.r.id,
  )
  check(rows.length === 2, 'A referenced observation is no longer visible here.', 409)
  const a = rows.find((x) => x.id === b.left),
    z = rows.find((x) => x.id === b.right)
  check(a.question === task.question, 'Start the link with a local observation.', 409)
  // A comparison can refer to existing evidence from a nearby area. It
  // never imports the outside incident, grants a task there or earns points.
  if (z.question !== task.question) {
    check(
      ['different_incident', 'challenge', 'possible_match', 'same_vessel', 'different_vessel'].includes(
        b.relation,
      ) &&
        a.craft === z.craft &&
        (await ctx.one(
          `SELECT 1 FROM coast_questions q JOIN coast_places other ON q.place=other.id
        JOIN coast_places here ON here.id=? WHERE q.id=? AND here.parent=other.parent`,
          task.place,
          z.question,
        )),
      'Outside the local comparison area.',
      409,
    )
  }
  const words = new Set(JSON.parse(a.sequences))
  const distinct =
    a.source !== z.source &&
    a.origin &&
    z.origin &&
    a.origin !== z.origin &&
    !JSON.parse(z.sequences).some((x) => words.has(x))
  const fullDates = a.event_date.length === 10 && z.event_date.length === 10
  const sameName = a.name && z.name && normalize(a.name) === normalize(z.name)
  const elapsed = (Date.parse(z.event_date) - Date.parse(a.event_date)) / 86400000
  const supported = {
    possible_match: sameName && a.event === z.event && elapsed === 0,
    different_incident: sameName && a.event === z.event && Math.abs(elapsed) > 365,
    follow_up: sameName && a.event === 'grounding' && z.event === 'recovery' && elapsed >= 0 && elapsed <= 14,
    challenge: a.event === z.event && elapsed === 0 && a.name && z.name && !sameName,
  }[b.relation]
  const comparison = a.question === z.question && distinct && fullDates && a.craft === z.craft && supported
  // A dated comparison may test a specific earlier hypothesis by replacing
  // its weaker second source. The new evidence must postdate the hypothesis.
  if (b.tests !== undefined) {
    check(comparison && /^[a-f0-9]{32}$/.test(b.tests), 'Only a checked comparison can test a proposal.', 409)
    const hypothesis = await ctx.one(
      `SELECT old.event_date,old.name,old.origin,p.source,p.sequences,
      h.person,raw.created FROM coast_visible h JOIN coast_notes raw ON raw.id=h.id JOIN coast_visible old ON old.id=h.rhs
      JOIN coast_passages p ON p.id=old.passage
      WHERE h.id=? AND h.question=? AND old.question=h.question AND h.lhs=? AND h.relation=?
      AND h.state='proposed' AND old.event=? AND old.craft=?`,
      b.tests,
      task.question,
      b.left,
      b.relation,
      z.event,
      z.craft,
    )
    const otherWords = new Set(JSON.parse(z.sequences))
    check(
      hypothesis &&
        hypothesis.person !== ctx.r.person &&
        hypothesis.created < z.created &&
        hypothesis.source !== z.source &&
        hypothesis.origin !== z.origin &&
        z.event_date.startsWith(hypothesis.event_date) &&
        (!hypothesis.name || normalize(hypothesis.name) === normalize(z.name)) &&
        !JSON.parse(hypothesis.sequences).some((x) => otherWords.has(x)),
      'The new reading must independently test the earlier proposal.',
      409,
    )
  }
  const ends = [b.left, b.right]
  return {
    state: comparison ? 'comparison' : 'proposed',
    relation: b.relation,
    lhs: b.left,
    rhs: b.right,
    dedup: ['link', b.relation, ...(b.relation === 'follow_up' ? ends : ends.sort())],
  }
}

export const craftTypes = [
  'barge',
  'ship',
  'tug',
  'steamer',
  'schooner',
  'vessel',
  'tanker',
  'freighter',
  'liner',
  'brig',
  'boat',
  'carrier',
  'cargo ship',
  'sloop',
  'brigantine',
  'yawl',
  'shipwreck',
  'wreck',
  'steamship',
  'trawler',
  'goleta',
  'barco',
  'buque',
  'navire',
  'bateau',
  'schiff',
  'nave',
  'ferry',
  'steam ferry',
  'bulk carrier',
  'corvette',
  'warship',
  'destroyer',
  'cruiser',
  'submarine',
  'battleship',
  'frigate',
]
