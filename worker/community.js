import { evidenceStatus } from './peer.js'
import { readCookie } from './accounts.js'

const labels = {
  area: 'Independent records connect an incident to this town',
  source: 'Relevant source documented',
  finding: 'Documented finding',
  corroboration: 'A separate record supports the claim',
  challenge: 'A separate source documents a conflicting date',
  comparison: 'Compared separate records',
  correction: 'Evidence-backed correction',
  identification: 'Linked vessel records',
  reuse: 'Another contributor built on this evidence',
}
const types = [
  'source',
  'discovery',
  'corroboration',
  'correction',
  'challenge',
  'identification',
  'extension',
]
const id = /^[a-f0-9]{32}$/
const iso = (n) => new Date(n).toISOString()
const identity = (row) => ({ visibility: 'public', anonymous: false, handle: row.handle, name: row.byline })
const link = (url, label) => ({ visibility: 'public', url, label })
// The library has a public case key and no public run handle. Never use
// the private runs.id as a fallback for an activity or award link.
const casePath = (row) =>
  /^library-(?:gap|compare|review|record)-[a-z0-9][a-z0-9-]{0,115}$/.test(row.trip)
    ? '/campaign/' + row.trip.slice(8)
    : null
const research = (row) =>
  link(
    (casePath(row) || '/discover/shared/' + row.trip) + '#item-' + row.id,
    row.vessel || 'View investigation',
  )
const words = (value) => value.replaceAll('_', ' ')
const pageSize = 20
function page(rows, project, cursor = (row) => String(row.seq)) {
  return {
    items: rows.slice(0, pageSize).map(project),
    nextCursor: rows.length > pageSize ? cursor(rows[pageSize - 1]) : null,
  }
}
function assessment(row) {
  if (row.verdict === 'supersede') return 'superseded'
  if (row.verdict === 'decline') return 'not_supported'
  if (row.basis === 'source_changed' && !row.verdict) return 'source_changed'
  if (casePath(row) && !row.verdict)
    return row.status === 'disputed' ? 'disputed' : row.counted ? 'reading' : 'lead'
  if (row.confidence && !row.corrected && row.verdict !== 'support') return row.confidence
  if (row.status === 'disputed') return 'disputed'
  if (row.corrected || row.verdict === 'support') return 'reviewed'
  if (row.basis === 'independent' && row.type === 'corroboration') return 'corroborated'
  if (row.origin) return 'text_matched'
  return row.kind === 'fact' || row.kind === 'request' || row.basis === 'reference_only' ? 'lead' : 'reported'
}
function summary(r, state) {
  if (state === 'source_changed')
    return 'This source changed. The historical citation remains available. Its reading and points are suspended until the publisher confirms the original again.'
  if (casePath(r) && !r.verdict) {
    if (state === 'disputed') return 'The published readings disagree. Compare the stages and their sources.'
    return (
      {
        document_link:
          'A lead for another researcher. The document mentions the name, year and a casualty. It has no vote.',
        inquiry_link: 'The official report was located. It did not pass the checks for a dated reading.',
        library_reading:
          'One dated reading counts toward this record. Open the record for the current support behind each field.',
        overlapping_reading:
          'Matched text, with no separate vote. Check the contributor, publisher and wording.',
        passage_match: 'The words match a passage in the source. The link is available for further research.',
      }[r.basis] || 'A source for the research library.'
    )
  }
  if (r.peerFix)
    return (
      'Two or more checked accounts support ' +
      r.value +
      ' over ' +
      r.previousDate +
      '. The earlier reading stays in the history.'
    )
  if (r.peerReplacement)
    return 'Separate accounts support ' + r.newDate + '. This earlier date remains available for comparison.'
  if (r.corrected)
    return (
      'Review changed the reported ' +
      words(r.predicate) +
      ' from ' +
      r.previous_value +
      ' to ' +
      r.value +
      '. The earlier account remains in the history.'
    )
  if (r.new_value)
    return 'Review replaced this reading with ' + r.new_value + '. The original submission remains available.'
  if (state === 'superseded')
    return 'A reviewer replaced this conclusion. The original submission remains available.'
  if (state === 'not_supported') return 'The reviewer found insufficient evidence for this reading.'
  if (r.confidence && state !== 'reviewed') {
    const count = r.support === 1 ? '1 matching record' : r.support + ' matching records'
    if (state === 'disputed')
      return 'Sources disagree on this date. ' + count + ' counted for this reading. Compare both accounts.'
    if (!r.matched)
      return 'The server could not match this citation to a passage. Other sources can still support this date.'
    if (!r.counted)
      return (
        'The text matches. ' +
        {
          same_publisher: 'This publisher already counts for this event.',
          same_contributor: 'This researcher already counts for this event.',
          unclassified_publisher: 'We cannot establish a separate publisher for this citation.',
          overlapping_text: 'The text overlaps another account. It does not add a separate source.',
        }[r.countReason]
      )
    if (r.support >= 2)
      return count + ' from different contributors and publishers. Their accounts may share earlier sources.'
    return 'One source names the vessel, event and date. Another researcher can check a separate account.'
  }
  if (state === 'disputed')
    return 'The sources disagree. Compare the competing readings in the research record.'
  if (state === 'reviewed') return 'A reviewer checked the cited evidence and accepted this reading.'
  if (state === 'corroborated') return 'A separate source supports the same finding.'
  if (r.basis === 'archive') return 'An archive search turned up a possible match. Check the original page.'
  if (r.kind === 'identity') return 'A proposed connection between records. The identification is still open.'
  if (r.kind === 'request') return 'An open question for another researcher.'
  if (r.basis === 'reader_reported')
    return 'A researcher reported this date. Check it against a separate account.'
  return words(r.basis) + ' · ' + words(state)
}
function entry(r) {
  const rules = r.rules?.split(',') || []
  const state = assessment(r)
  const explanation =
    (state === 'source_changed' &&
      'Support and any points for this reading are on hold because the source changed.') ||
    (casePath(r) &&
      {
        finding: 'First eligible dated reading for this research question.',
        corroboration: 'A separate eligible source checks a previously read field.',
        challenge: 'An eligible source reads a field differently. The question remains open.',
      }[r.rules]) ||
    rules.map((k) => labels[k]).join('. ') ||
    (state === 'superseded'
      ? 'Stronger evidence replaced this reading.'
      : state === 'not_supported'
        ? 'Review found insufficient support.'
        : state === 'disputed'
          ? 'Different readings remain open. Disagreement alone does not change credit.'
          : casePath(r)
            ? 'Published with attribution. Only distinct, eligible dated readings can earn points here.'
            : state === 'reported' || state === 'lead'
              ? 'Published with attribution. Points follow a source match or qualifying reuse.'
              : 'No additional award for this evidence under the current rules.')
  const topic = casePath(r)
    ? r.counted
      ? 'Investigation source'
      : 'Document lead'
    : words(r.predicate || r.kind)
  const value =
    r.basis === 'reader_reported'
      ? new Date(r.value + 'T00:00:00Z').toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : r.value
  const title = [r.vessel || r.area, topic === 'mention' ? 'Source lead' : topic, value]
    .filter(Boolean)
    .join(' · ')
  return {
    id: r.id,
    visibility: 'public',
    anonymous: false,
    contributor: identity(r),
    title,
    type: r.type,
    status: r.status,
    assessment: state,
    ...(r.confidence ? { evidenceStatus: evidenceStatus(r) } : {}),
    review: r.verdict ? { verdict: r.verdict, reason: r.reason, revision: r.revision } : null,
    summary: summary(r, state),
    area: r.area,
    timestamp: iso(r.published),
    points: r.points,
    explanation,
    awards: rules,
    research: research(r),
    details: '/api/community/contribution/' + r.id,
    record: casePath(r) || '/discover/record/' + r.question + '?subject=' + r.subject,
    evidence:
      casePath(r) && r.citation
        ? [link(r.citation, 'Open source'), link(casePath(r), 'Compare evidence')]
        : r.citation
          ? [
              link(r.citation, 'Open source'),
              ...(r.confidence || r.corrected || r.new_value
                ? [link('/discover/record/' + r.question, 'Compare evidence')]
                : []),
            ]
          : [],
  }
}
const orderKey = (query, check) => {
  const key = query.get('cursor')
  check(key === null || (/^[1-9]\d{0,15}$/.test(key) && Number.isSafeInteger(+key)), 'Invalid cursor.')
  return key ? +key : Number.MAX_SAFE_INTEGER
}
async function profile(ctx, handle) {
  const { one, all, check } = ctx
  const row = await one(
    `SELECT handle,byline,min(published) joined,count(*) contributions,
 count(DISTINCT CASE WHEN vessel IS NOT NULL THEN CASE WHEN trip LIKE 'library-%' THEN trip ELSE vessel END END) ships,count(DISTINCT CASE WHEN citation IS NOT NULL THEN source END) sources,
 sum(points) points,sum(verdict='support' OR corrected IS NOT NULL) reviewed,
 sum(status='corrected') superseded,sum(status='disputed') disputed
 FROM contribution_feed WHERE handle=? GROUP BY handle`,
    handle,
  )
  check(row, 'No shared profile.', 404)
  const [areas, vessels, earned, peer] = await Promise.all([
    all('SELECT DISTINCT area FROM contribution_feed WHERE handle=? ORDER BY area LIMIT 24', handle),
    all(
      `SELECT vessel,trip,id FROM (SELECT vessel,trip,id,row_number() OVER(PARTITION BY CASE WHEN trip LIKE 'library-%' THEN trip ELSE vessel END ORDER BY seq DESC) n
 FROM contribution_feed WHERE handle=? AND vessel IS NOT NULL) WHERE n=1 ORDER BY vessel LIMIT 24`,
      handle,
    ),
    all(
      `SELECT a.rule,count(*) n FROM recognition_awards a JOIN contribution_feed f ON f.id=a.item AND f.person=a.person WHERE f.handle=? GROUP BY a.rule ORDER BY a.rule`,
      handle,
    ),
    one(
      `SELECT count(DISTINCT b.person) peers FROM recognition_entries e
 JOIN contributor_handles h ON h.person=e.person JOIN recognition_entries b ON (b.target=e.id OR b.subject=e.id)
 JOIN recognition_awards a ON a.item=b.id
 WHERE h.handle=? AND b.person<>e.person AND a.rule IN ('corroboration','comparison','correction','challenge')`,
      handle,
    ),
  ])
  return {
    ...identity(row),
    joined: iso(row.joined),
    totals: { contributions: row.contributions, ships: row.ships, sources: row.sources, points: row.points },
    reputation: {
      reviewed: row.reviewed || 0,
      superseded: row.superseded || 0,
      disputed: row.disputed,
      assessingPeers: peer.peers,
    },
    areas: areas.map((x) => x.area),
    vessels: vessels.map(research),
    milestones: earned.map((x) => ({
      visibility: 'public',
      type:
        { area: 'discovery', finding: 'discovery', reuse: 'extension', comparison: 'extension' }[x.rule] ||
        x.rule,
      label: labels[x.rule],
      description: x.n + ' active ' + (x.n === 1 ? 'award' : 'awards'),
    })),
  }
}

async function activity(ctx, handle) {
  const { query, all, check } = ctx
  const key = orderKey(query, check)
  const type = query.get('type') || '',
    area = query.get('area') || '',
    researcher = handle || query.get('researcher') || ''
  check(
    (!type || types.includes(type)) && area.length <= 160 && (!researcher || id.test(researcher)),
    'Invalid activity filter.',
  )
  const rows = await all(
    `SELECT * FROM contribution_feed WHERE seq<? AND (?='' OR type=?) AND
 (?='' OR area=?) AND (?='' OR handle=?) ORDER BY seq DESC LIMIT 21`,
    key,
    type,
    type,
    area,
    area,
    researcher,
    researcher,
  )
  const areas = await all(
    "SELECT DISTINCT area FROM contribution_feed WHERE (?='' OR handle=?) ORDER BY area LIMIT 60",
    researcher,
    researcher,
  )
  const names = handle
    ? []
    : await all('SELECT handle,byline FROM contribution_feed GROUP BY handle ORDER BY max(seq) DESC LIMIT 60')
  return { ...page(rows, entry), areas: areas.map((r) => r.area), researchers: names.map(identity) }
}

async function board({ all, query, check }) {
  const category = query.get('category') || 'all'
  const key = query.get('cursor') || '0-' + '0'.repeat(32)
  check(
    (category === 'all' || types.includes(category)) && /^\d{1,12}-[a-f0-9]{32}$/.test(key),
    'Invalid board filter.',
  )
  const [points, handle] = key.split('-')
  const rows = await all(
    `WITH ranked AS (
 SELECT *,sum(points) OVER(PARTITION BY handle) AS score,
 row_number() OVER(PARTITION BY handle ORDER BY points DESC,seq DESC) AS chosen
 FROM contribution_feed WHERE points>0 AND (?='all' OR type=?)
 ), leaders AS (
 SELECT *,rank() OVER(ORDER BY score DESC) AS position FROM ranked WHERE chosen=1)
 SELECT * FROM leaders WHERE ?=0 OR score<? OR (score=? AND handle>?)
 ORDER BY score DESC,handle LIMIT 21`,
    category,
    category,
    +points,
    +points,
    +points,
    handle,
  )
  return page(
    rows,
    (r) => ({
      visibility: 'public',
      contributor: identity(r),
      rank: r.position,
      value: r.score,
      unit: 'points',
      featured: entry(r),
    }),
    (r) => r.score + '-' + r.handle,
  )
}

async function owner(ctx) {
  const { req, one, digest, check } = ctx
  const cookie = readCookie(req, '__Host-els-session')
  check(
    cookie &&
      !req.headers.has('authorization') &&
      (!req.headers.has('origin') || req.headers.get('origin') === new URL(req.url).origin),
    'Sign in with Google.',
    401,
  )
  const row = await one(
    `SELECT h.* FROM web_sessions s JOIN contributor_handles h USING(person)
 JOIN google_accounts g USING(person) WHERE s.proof=? AND s.expires>?`,
    await digest(cookie),
    Date.now(),
  )
  check(row, 'Sign in with Google.', 401)
  return row
}

async function notifications(ctx, me) {
  const key = orderKey(ctx.query, ctx.check)
  const rows = await ctx.all(
    `WITH inbox AS (
 SELECT n.seq,n.item,coalesce(max(CASE WHEN a.target=n.original THEN n.original END),min(n.original)) original FROM recognition_notifications n JOIN recognition_entries a ON a.id=n.item
 WHERE recipient=? AND n.seq<? GROUP BY n.seq,n.item ORDER BY n.seq DESC LIMIT 21)
 SELECT f.*,i.seq marker,i.original FROM inbox i JOIN contribution_feed f ON f.id=i.item
 ORDER BY i.seq DESC`,
    me.person,
    key,
  )
  const parents = await ctx.all(
    'SELECT * FROM contribution_feed WHERE id IN (SELECT value FROM json_each(?))',
    JSON.stringify(rows.map((r) => r.original)),
  )
  const byId = new Map(parents.map((r) => [r.id, entry(r)]))
  return page(
    rows.filter((r) => byId.has(r.original)),
    (r) => {
      const action = ['challenge', 'correction', 'corroboration'].includes(r.type) ? r.type : 'extension'
      return {
        visibility: 'public',
        id: 'n' + r.marker,
        unread: r.marker > me.seen,
        action,
        original: byId.get(r.original),
        response: { ...entry(r), type: action },
      }
    },
    (r) => String(r.marker),
  )
}
async function ledger(ctx, me) {
  const key = orderKey(ctx.query, ctx.check)
  const rows = await ctx.all(
    `SELECT l.seq,l.at,l.delta,l.version,l.rule,l.cause,f.trip,f.id,f.vessel
 FROM recognition_ledger l LEFT JOIN contribution_feed f ON f.id=l.item AND f.person=l.person
 WHERE l.person=? AND l.seq<? ORDER BY l.seq DESC LIMIT 21`,
    me.person,
    key,
  )
  return page(rows, (r) => ({
    id: String(r.seq),
    timestamp: iso(r.at),
    delta: r.delta,
    rule: r.rule,
    version: r.version,
    explanation: (r.delta < 0 ? 'Reversed · ' : '') + labels[r.rule] + ' · ' + words(r.cause),
    research: r.id ? research(r) : null,
  }))
}

async function detail(ctx, item) {
  const row = await ctx.one('SELECT * FROM contribution_feed WHERE id=?', item)
  ctx.check(row, 'No public contribution.', 404)
  const decisions = await ctx.all(
    `SELECT d.seq,d.at,d.reason,d.verdict,b.id replacement
 FROM recognition_reviews d JOIN recognition_entries a ON a.id=d.item
 LEFT JOIN recognition_entries b ON b.id=d.replacement
 WHERE d.item=? AND d.seq<? ORDER BY d.seq DESC LIMIT 21`,
    item,
    orderKey(ctx.query, ctx.check),
  )
  const awards = await ctx.all(
    `SELECT a.rule,a.points,a.version,b.id via FROM recognition_awards a
 JOIN recognition_entries b ON b.id=a.via WHERE a.item=? ORDER BY a.rule`,
    item,
  )
  return {
    contribution: entry(row),
    awards,
    decisions: page(decisions, (d) => ({
      timestamp: iso(d.at),
      reason: d.reason,
      verdict: d.verdict,
      replacement: d.replacement,
    })),
  }
}

export async function community(ctx) {
  const { path, data, one, check } = ctx
  const route = path.slice('/api/community/'.length)
  if (route === 'activity') return data(await activity(ctx))
  if (route === 'leaderboard') return data(await board(ctx))
  const single = /^contribution\/([a-f0-9]{32})$/.exec(route)
  if (single) return data(await detail(ctx, single[1]))
  const match = /^profile\/([a-f0-9]{32})(\/contributions)?$/.exec(route)
  if (match) {
    if (!match[2]) return data(await profile(ctx, match[1]))
    check(
      await one('SELECT 1 FROM contribution_feed WHERE handle=? LIMIT 1', match[1]),
      'No shared profile.',
      404,
    )
    return data(await activity(ctx, match[1]))
  }
  check(['me', 'me/notifications', 'me/ledger'].includes(route), 'Unknown community page.', 404)
  const me = await owner(ctx)
  if (route === 'me/notifications') return data(await notifications(ctx, me))
  if (route === 'me/ledger') return data(await ledger(ctx, me))
  const mine = await activity(ctx, me.handle)
  const counts = await one(
    `SELECT count(*) entries,count(*) FILTER(WHERE points>0) recognized,
 count(*) FILTER(WHERE status='disputed') disputed FROM contribution_feed WHERE person=?`,
    me.person,
  )
  const decisions = await ctx.all(
    `SELECT d.verdict,d.reason,d.at,f.id,f.vessel,f.trip FROM recognition_reviews d
 JOIN contribution_feed f ON f.id=d.item WHERE f.person=? ORDER BY d.seq DESC LIMIT 10`,
    me.person,
  )
  const { unread } = await one(
    'SELECT count(DISTINCT seq) unread FROM recognition_notifications WHERE recipient=? AND seq>?',
    me.person,
    me.seen,
  )
  return data({
    ...mine,
    profile: counts.entries ? await profile(ctx, me.handle) : null,
    unread,
    decisions: decisions.map((r) => ({
      verdict: r.verdict,
      reason: r.reason,
      timestamp: iso(r.at),
      research: research(r),
    })),
    outcomes: [
      { label: 'Recognized', count: counts.recognized, detail: 'Contributions with active awards.' },
      {
        label: 'Open disagreements',
        count: counts.disputed,
        detail: 'Differences that merit a second look.',
      },
    ],
    next: [link('/discover', 'Explore research'), link('/atlas.html', 'Research a place')],
  })
}

export async function acknowledge({ person, b, check, run, data }) {
  check(
    typeof b.through === 'string' &&
      /^n[1-9]\d{0,15}$/.test(b.through) &&
      Number.isSafeInteger(+b.through.slice(1)),
    'Choose a notification.',
  )
  const result = await run(
    `UPDATE contributor_handles SET seen=max(seen,?) WHERE person=?
 AND EXISTS(SELECT 1 FROM recognition_notifications WHERE recipient=? AND seq=?)`,
    +b.through.slice(1),
    person.id,
    person.id,
    +b.through.slice(1),
  )
  check(result.meta.changes > 0, 'Notification unavailable.', 404)
  return data({ ok: true })
}
