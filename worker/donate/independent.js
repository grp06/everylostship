import redirects from '../../catalog/redirects.json' with { type: 'json' }
import { featuredMission, resolution } from '../discovery/state.js'
import { record } from '../library.js'
import { publisherSeries } from '../peer.js'
import { diaryHost, registerSource, registerHint, registerShip, paired, rotation } from './register.js'
import { scans, scanHint, scanSource } from './scans.js'
import { evidence } from './publish.js'

// Published disagreements only. The featured briefs also contain answers,
// so use their question and identity but supply a separate search method.
export const conflicts = new Map([
  ['ship/malmi-1979-10ff53a41266/voyage',
    'The loss list and the marine agency give different routes. Check a departure notice or cargo manifest.'],
  ['ship/thistlemor-1909-9d812442a747/log',
    'The inquiry and the hydrographic record give different survivor counts. Look for the rescue ship’s log.'],
  ['ship/heathfield-1910-e840d1e83880/length',
    'The launch notice and the inquiry give different lengths. Check which endpoints each surveyor used.'],
])

function editorial() {
  const choices = []
  for (const [id, method] of conflicts) {
    const [, slug, mission] = id.split('/')
    const brief = featuredMission(slug, mission)
    if (!brief || resolution(id) || Object.hasOwn(redirects, slug)) continue
    const { name, year, question } = brief
    choices.push({ priority: 2, task: { id, slug, name, year, question,
      method: method + ' Find an independent original record. Cite the entry and explain how you identified the vessel.' } })
  }
  return choices
}

const day = 86_400_000
const targetPattern = /^verify\/([a-z0-9][a-z0-9-]{0,99})\/(sinking|grounding|collision|fire|abandonment)$/
const method = 'Find an independent original account. Look for a public archive or museum article with one sentence ' +
  'naming the ship, event and full date. Match the vessel type and distinguish separate events. ' +
  'Skip the excluded publishers, their affiliates and reprints. Trace quotations back to the original record. ' +
  'Cite the article and passage location. If you cannot establish the date, file unresolved.'

async function dates(env, slug, predicate) {
  if (Object.hasOwn(redirects, slug)) return []
  const rows = await evidence(env, slug)
  if (!rows.length) return []
  const ship = await record(env, slug)
  if (!ship || !Number.isInteger(ship.year)) return []
  const detail = JSON.parse(ship.detail)
  if (detail.redirect) return []
  const { name, year, kind } = ship
  const choices = []
  for (const [event, group] of Map.groupBy(rows, r => r.predicate)) {
    if (predicate && predicate !== event) continue
    const status = group[0].status
    if (status === 'corroborated' || group.some(r => Number(r.day.slice(0, 4)) !== year)) continue
    const excludePublishers = [...new Set(group.map(r => registerSource(slug, r.source) || scanSource(slug, r.source)?.family || publisherSeries(new URL(r.source).hostname)))].sort()
    const hint = event === 'sinking' && registerHint(slug, excludePublishers)
    if (detail.possible?.length && !(hint && await registerShip(env, ship, ship))) continue
    const task = {
      id: 'verify/' + slug + '/' + event, slug, name, year, kind, predicate: event, excludePublishers,
      question: 'What was the exact date of the ' + event + ' involving ' + name + '?', method, ...hint,
    }
    // This comparison stays inside the allocator. Only task is stored or returned.
    choices.push({ priority: status === 'disputed' ? 0 : 1, task,
      expected: JSON.stringify(group.map(r => [r.day, r.source])) })
  }
  return choices
}

export async function checks(env, target) {
  if (target !== 'verify/next') {
    const match = targetPattern.exec(target)
    return match ? dates(env, match[1], match[2]) : []
  }
  // Bound catalog reads. Rank the entire active ledger before sampling,
  // then let the public projection decide which dates actually qualify.
  const now = Date.now()
  const { results } = await env.DB.prepare(
    `WITH leased AS MATERIALIZED (
       SELECT json_extract(task,'$.id') id FROM donation_runs
       WHERE started>=? AND submitted IS NULL AND expires>? AND json_valid(task)
     )
     SELECT slug FROM donation_active
     WHERE NOT EXISTS (SELECT 1 FROM leased WHERE id='verify/'||slug||'/'||predicate)
     GROUP BY slug,predicate HAVING count(DISTINCT day)>1 OR count(*)=1
     ORDER BY count(DISTINCT day)>1 DESC,max(published) DESC,slug,predicate LIMIT 12`,
  ).bind(now - day, now).all()
  const slugs = new Set(results.map(r => r.slug))
  const groups = await Promise.all([...slugs].map(slug => dates(env, slug)))
  // Cold start with reviewed pairs. Check the published catalog first.
  // Passing [] to the lease guard prevents assigning a first reading
  // after a concurrent publication. Do not send the existing catalog date.
  const pairs = []
  for (const ship of [...paired, ...await rotation(now)]) {
    const { name, slug, year } = ship
    if (slugs.has(slug) ||
        Object.hasOwn(redirects, slug) || !await registerShip(env, ship)) continue
    pairs.push({ priority: 2, rank: paired.includes(ship) ? 0 : 2, expected: '[]', task: {
      id: 'verify/' + slug + '/sinking', slug, name, year, predicate: 'sinking', excludePublishers: [],
      question: 'When does the British loss list report the sinking of ' + name + '?',
      ...registerHint(slug, [diaryHost]),
    } })
  }
  for (const scan of scans) {
    const { slug, name, predicate } = scan
    if (slugs.has(slug) || Object.hasOwn(redirects, slug)) continue
    const ship = await record(env, slug)
    if (ship?.name !== name || ship.year !== Number(scan.day.slice(0, 4)) || JSON.parse(ship.detail).redirect) continue
    pairs.push({ priority: 2, expected: '[]', task: {
      id: 'verify/' + slug + '/' + predicate, slug, name, year: ship.year, predicate, excludePublishers: [],
      question: 'Which day does the original document give for the ' + predicate + ' of ' + name + '?',
      ...scanHint(scan),
    } })
  }
  return [...groups.flat(), ...pairs, ...editorial()]
}

// Read and issue use the same selection. Recheck public membership inside
// the INSERT so withdrawal or a new reading cannot leave a stale assignment.
// All grants last 15 minutes. One day on donation_started covers every live
// lease and lets equally urgent questions rotate after a completed report.
const choice = `WITH recent AS MATERIALIZED (
    SELECT CASE WHEN json_valid(task) THEN json_extract(task,'$.id') END id,submitted,expires
    FROM donation_runs WHERE started>=?1
  ), candidates AS (
    SELECT value->>'task' task, value->>'priority' priority, value->>'expected' expected, coalesce(value->>'rank',1) rank
    FROM json_each(?2)
  )
  SELECT c.task FROM candidates c LEFT JOIN recent r ON r.id=c.task->>'id'
  WHERE c.expected IS NULL OR c.expected=(
    SELECT json_group_array(json_array(day,source)) FROM (
      SELECT day,source FROM donation_active
      WHERE slug=c.task->>'slug' AND predicate=c.task->>'predicate' ORDER BY day,source
    )
  )
  GROUP BY c.task HAVING count(*) FILTER (WHERE r.submitted IS NULL AND r.expires>?3)=0
  ORDER BY c.priority,count(r.submitted),c.rank,c.task LIMIT 1`

export async function previewCheck(env, target) {
  const pool = await checks(env, target)
  if (!pool.length) return null
  const now = Date.now()
  const row = await env.DB.prepare(choice).bind(now - day, JSON.stringify(pool), now).first()
  return row ? { task: JSON.parse(row.task), target } : null
}

export const checkIssue = `INSERT INTO donation_runs(id,proof,task,started,expires)
  SELECT ?4,?5,task,?3,?6 FROM (${choice})
  WHERE (SELECT count(*) FROM donation_runs WHERE started>=?1) < 500
    AND (SELECT count(*) FROM donation_runs WHERE started>=?7) < 30
  ON CONFLICT(id) DO NOTHING RETURNING task`
