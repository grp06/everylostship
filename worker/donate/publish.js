import { allowed, normalize } from '../evidence.js'
import { date } from '../claims.js'
import { fold, record, search } from '../library.js'
import { articleURL } from '../open-sources.js'
import { direct, matchEvent, publisherSeries } from '../peer.js'
import { eventReading, inspectPassage, seriesOf, signalWords } from '../campaign-prose.js'
import { overlapFor, publisherBlocks } from '../campaign-context.js'
import { assigned } from './resolve.js'

const events = {
  sinking: 'Sinking', grounding: 'Grounding', collision: 'Collision', fire: 'Fire', abandonment: 'Abandonment',
}
const validSlug = (s) =>
  typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(s) && !/[a-f0-9]{32}/.test(s)

function shipTask(row) {
  const task = assigned(row.task)
  if (row.outcome !== 'lead' || !validSlug(task?.slug) || task.reading || !Number.isInteger(task.year)) return
  if (typeof task.name !== 'string' || typeof task.id !== 'string') return
  if (task.id === task.slug) return task
  if (/^ship\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(task.id) && task.id.split('/')[1] === task.slug) return task
}

async function catalogShip(env, task) {
  const row = await record(env, task.slug)
  if (!row || row.year !== task.year || fold(row.name) !== fold(task.name)) return
  const detail = JSON.parse(row.detail)
  const name = fold(row.name)
  if (detail.redirect || detail.possible?.length || name.length < 3 ||
      /[?()/]|\b(?:unknown|unnamed|unidentified|uncertain|possibly|probably|wreckage|unconfirmed)\b/i.test(row.name)) return
  // Search includes aliases and names with a different ship prefix. Fail closed
  // on additional candidates instead of picking the first catalog match.
  const { items, after } = await search(env, { q: name, year: row.year, limit: 2 })
  if (after || items.length !== 1 || items[0].slug !== task.slug) return
  return { vessel: row.name, year: row.year, craft: row.kind, catalogDate: detail.sources?.[0]?.date }
}

const articlePath = /^\/(?:[a-z0-9][a-z0-9_-]{0,60}\/){0,7}[a-z0-9][a-z0-9_-]{1,119}(?:\.html?)?\/?$/i
const sensitive = /\b(?:private|secret|session|profile|account|users?|invites?|messages?|token|login|logout|admin|auth|password|reset|share|download|search|comments?|forum|redirect|api|gps|lat|lon|coordinates?)\b|[a-z0-9]{24}|\d{9}/i
function supported(u) {
  return publisherSeries(u.hostname) && seriesOf(u) && articlePath.test(u.pathname) &&
    !sensitive.test(u.pathname.replaceAll('_', '-')) &&
    !/\/(?:wrecks?|shipwrecks?|sites?|charts?|surveys?)[/_-]\d{3,}/i.test(u.pathname)
}

function source(raw, helpers) {
  if (typeof raw !== 'string' || /[?#%]/.test(raw)) return
  let u
  try {
    u = articleURL(helpers, raw)
  } catch {
    return
  }
  if (supported(u)) return u
}

// Only approved archive links and canonical calendar articles retain a path.
function publicLink(u) {
  const calendar = u.hostname === 'www.history.com' &&
    /^\/this-day-in-history\/[a-z]+-\d{1,2}\/[a-z0-9-]+$/.test(u.pathname)
  return supported(u) && (calendar || allowed(u.href)?.record === u.href) ? u.href : u.origin + '/'
}

// Require one affirmative dated sentence in the publisher's own visible prose.
// Neither the donor's wording nor a provider's summary enters this check.
function observation(html, u, brief) {
  const blocks = publisherBlocks(html, u.href)
  if (!blocks) return { problem: 'The publisher did not confirm this exact article address. The report stays private.' }
  // Calendar articles often use historical present. Normalize only an
  // intransitive sinking. "A sinks B" must never become evidence about A.
  for (const block of blocks) {
    block.text = block.text.replace(/\b(?:U\.S\.S\.|H\.M\.S\.|R\.M\.S\.|S\.S\.)(?=\s+[A-Z])/g, m => m.replaceAll('.', ''))
      .replace(/\bsinks(?= (?:in|off|on|at|near|during)\b)/g, 'sank')
  }
  const name = fold(brief.vessel)
  let candidate
  for (const block of blocks) {
    if (!block.eligible || !normalize(block.text).includes(name)) continue
    if (block.text.length > 5400) return
    for (const sentence of block.text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)) {
      const words = normalize(sentence)
      if (!(' ' + words + ' ').includes(' ' + name + ' ')) continue
      const day = date(words)
      if (day && Number(day.slice(0, 4)) !== brief.year) return
      const reading = eventReading(brief, sentence)
      if (!reading?.exact) continue
      if (candidate) return
      candidate = sentence
    }
  }
  if (!candidate) return
  const found = inspectPassage(brief, candidate, blocks)
  if (!found?.identified || found.attributed || !Object.hasOwn(events, found.event)) return
  const predicate = found.event
  const day = found.claims[predicate + '.date']
  const words = matchEvent([candidate], name, predicate, day)
  if (!day || !words || words !== found.text) return
  return { predicate, day, words, overlap: overlapFor(signalWords(words, brief), found.neighbors) }
}

// A duplicate cannot become support or manufacture a dispute. The final
// eligibility check and comparison are in the same write, including on races.
const insert = `INSERT INTO donation_publications
  (receipt,slug,predicate,day,source,family,fingerprint,overlap,published)
  SELECT r.id,?1,?2,?3,?4,?5,?6,?7,?8 FROM donation_runs r
  WHERE r.id=?9 AND r.owner=?10 AND r.keep_report=1 AND r.outcome='lead'
    AND r.reviewed IS NOT 'dismiss' AND r.url=?11 AND r.task=?12
    AND NOT EXISTS (
      SELECT 1 FROM donation_active a WHERE a.slug=?1 AND a.predicate=?2 AND
        (a.owner=r.owner OR a.family=?5 OR a.fingerprint=?6 OR EXISTS (
          SELECT value FROM json_each(a.overlap) INTERSECT SELECT value FROM json_each(?7))))
  ON CONFLICT(receipt) DO NOTHING`

// Recheck the public projection before counting. A retired link must not
// corroborate a date once it can no longer be displayed.
async function active(env, slug) {
  const { results } = await env.DB.prepare(
    `SELECT receipt,predicate,day,source,date(published/1000,'unixepoch') published
     FROM donation_active WHERE slug=? ORDER BY predicate,day,source`,
  ).bind(slug).all()
  const rows = new Map()
  const dates = new Map()
  for (const { receipt, predicate, day, source, published } of results) {
    if (!Object.hasOwn(events, predicate) || !/^\d{4}-\d\d-\d\d$/.test(day) ||
        !/^\d{4}-\d\d-\d\d$/.test(published) || !URL.canParse(source)) continue
    const u = new URL(source)
    if (u.protocol !== 'https:' || u.port || !publisherSeries(u.hostname) || publicLink(u) !== source) continue
    rows.set(receipt, { predicate, day, source, published })
    if (!dates.has(predicate)) dates.set(predicate, [])
    dates.get(predicate).push(day)
  }
  for (const item of rows.values()) {
    const days = dates.get(item.predicate)
    item.status = days.length === 1 ? 'reported' : days.every(day => day === item.day) ? 'corroborated' : 'disputed'
  }
  return rows
}

export async function evidence(env, slug) {
  if (!validSlug(slug) || !env.DB) return []
  return [...(await active(env, slug)).values()]
}

export async function publicEvidence(env, u, { check, data }) {
  const slug = u.searchParams.get('slug')
  check([...u.searchParams.keys()].join() === 'slug' && validSlug(slug), 'Choose one ship.')
  return data({ slug, evidence: await evidence(env, slug) })
}

async function statusFor(env, id, task, helpers) {
  const row = await helpers.one(
    `SELECT r.reviewed,p.withdrawn,p.receipt FROM donation_runs r
     LEFT JOIN donation_publications p ON p.receipt=r.id WHERE r.id=? AND r.keep_report=1`, id,
  )
  if (!row || row.reviewed === 'dismiss') return { status: 'hidden' }
  if (!row.receipt) return { status: 'private' }
  if (row.withdrawn !== null) return { status: 'withdrawn' }
  return (await active(env, task.slug)).get(id) || { status: 'hidden' }
}

// Only the authenticated saved-report response carries the owner's existing
// receipt handle for the controls. Never attach it to a public observation.
export async function savedPublication(env, id, row, helpers) {
  const task = shipTask(row)
  if (!task || !source(row.url, helpers)) return
  return { id, slug: task.slug, ...await statusFor(env, id, task, helpers) }
}

export async function publish(env, b, owner, helpers) {
  const { check, data, one, run, digest } = helpers
  check(typeof b.id === 'string' && /^[a-f0-9]{32}$/.test(b.id), 'Invalid receipt.')
  check(['publish', 'withdraw', 'status'].includes(b.action), 'Choose a publication action.')
  const row = await one(
    'SELECT task,url,outcome FROM donation_runs WHERE id=? AND owner=? AND keep_report=1', b.id, owner,
  )
  check(row, 'This report is unavailable.', 403)
  const task = shipTask(row)
  check(task, 'Only dated ship leads can be checked.', 422)
  const current = await statusFor(env, b.id, task, helpers)
  if (b.action === 'status') return data(current)
  if (b.action === 'withdraw') {
    check(current.status !== 'private', 'No published observation.', 409)
    await run(`UPDATE donation_publications SET withdrawn=? WHERE receipt=? AND withdrawn IS NULL
      AND EXISTS (SELECT 1 FROM donation_runs WHERE id=? AND owner=? AND keep_report=1)`,
      Date.now(), b.id, b.id, owner)
    return data(await statusFor(env, b.id, task, helpers))
  }
  check(!['withdrawn', 'hidden'].includes(current.status), 'This report cannot be published.', 409)
  if (current.status !== 'private') return data(current)
  const u = source(row.url, helpers)
  check(u, 'This source is not eligible for automatic checking.', 422)
  const brief = await catalogShip(env, task)
  check(brief, 'The catalog could not identify one ship for this year.', 422)
  const reading = await direct(u, true, html => observation(html, u, brief) ||
    { problem: 'No unambiguous passage matched. Look for one sentence naming the ship, event and full date. The report stays private.' }).catch(() => null)
  check(reading, 'Could not read this page directly. Try again later. The report stays private.', 422)
  check(!reading.problem, reading.problem, 422)
  await run(insert, task.slug, reading.predicate, reading.day, publicLink(u), publisherSeries(u.hostname),
    await digest(reading.words), reading.overlap, Date.now(), b.id, owner, row.url, row.task)
  const result = await statusFor(env, b.id, task, helpers)
  check(result.predicate, 'This reading is unavailable or repeats existing evidence.', 409)
  return data(result)
}

const escape = (s) => s.replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export async function publishedEvidence(env, slug) {
  const items = await evidence(env, slug)
  if (!items.length) return ''
  return `<section id="guest-evidence"><h2>Dates from public sources</h2>
    <p>These dates were checked automatically. A second independent account can support a date or put it in dispute. The catalog stays unchanged.</p>
    <ul>${items.map(item => {
      const u = new URL(item.source)
      return `<li>${escape(events[item.predicate])} · <time>${escape(item.day)}</time> · ${escape(item.status)}
        <a href="${escape(item.source)}" rel="nofollow noopener noreferrer">${escape(u.hostname)}${u.pathname === '/' ? ' (publisher)' : ''} ↗</a></li>`
    }).join('')}</ul></section>`
}
