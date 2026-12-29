import { normalize } from '../evidence.js'
import { date } from '../claims.js'
import { fold, record, search } from '../library.js'
import { articleBlocks, publicLink, source } from './publishers.js'
import { direct, matchEvent, publisherSeries } from '../peer.js'
import { eventReading, inspectPassage, signalWords } from '../campaign-prose.js'
import { overlapFor } from '../campaign-context.js'
import { listHost, registerSource, registerShip, readRegister } from './register.js'
import { scanSource, scanLink, matchesScan, checkedPDF } from './scans.js'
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
  if (Object.hasOwn(events, task.predicate) && task.id === 'verify/' + task.slug + '/' + task.predicate) return task
  if (task.id === task.slug) return task
  if (/^ship\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(task.id) && task.id.split('/')[1] === task.slug) return task
}

async function catalogShip(env, task) {
  const row = await record(env, task.slug)
  if (!row || row.year !== task.year || fold(row.name) !== fold(task.name)) return
  const detail = JSON.parse(row.detail)
  const name = fold(row.name)
  if (detail.redirect || detail.possible?.length || name.length < 3 ||
      /^(?:she|her|they|them|their|its|hers|this|that)$/.test(name) ||
      /[?()/]|\b(?:unknown|unnamed|unidentified|uncertain|possibly|probably|wreckage|unconfirmed)\b/i.test(row.name)) return
  // Search includes aliases and names with a different ship prefix. Fail closed
  // on additional candidates instead of picking the first catalog match.
  const { items, after } = await search(env, { q: name, year: row.year, limit: 2 })
  if (after || items.length !== 1 || items[0].slug !== task.slug) return
  return { vessel: row.name, year: row.year, craft: row.kind, catalogDate: detail.sources?.[0]?.date }
}

// Only restate a finite verb immediately following the named subject.
// Keep the full sentence for both readers, context checks and comparison.
const forms = new Map([
  ['sinks', 'sank'], ['founders', 'foundered'],
  ['runs aground', 'ran aground'], ['goes aground', 'went aground'], ['catches fire', 'caught fire'],
  ['is sunk', 'was sunk'], ['is abandoned', 'was abandoned'], ['is rammed', 'was rammed'],
  ['was sent to the bottom', 'was sunk'], ['was driven aground', 'was grounded'],
])
const finite = new RegExp('\\b(?:' + [...forms.keys()].join('|') + ')(?= (?:in|off|on|at|near|during|by|under|with)\\b|[.]?$)', 'gi')
const ofMonth = /\b(?:the )?(\d{1,2})(?:st|nd|rd|th)? of (?=(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b)/gi
function prose(sentence, name) {
  const line = sentence.replace(ofMonth, '$1 ')
  if (line.length > 590) return line
  return line.replace(finite, (verb, index) =>
    (' ' + normalize(line.slice(0, index))).endsWith(' ' + name) ? forms.get(verb.toLowerCase()) : verb)
}

const incident = /\b(?:sinks?|sinking|sank|sunk|founder(?:s|ed)?|went down|goes down|abandon(?:ed|ment)?|aground|ground(?:ing|ed)|collid(?:e[sd]?|ing)|collision|rammed|fire)\b/
const denial = /\b(?:not|never|no such|denied|didn t|wasn t|instead|actually|wrong|error|mistake|mistaken|unverified|in doubt|uncertain|disputed|following day|next day|day before)\b/
const subject = /\b(?:she|it|the (?:ship|vessel|wreck|freighter|steamer|sinking|grounding|collision|fire|abandonment))\b/
const correction = /\b(?:correct|actual|true|revised|alternative|alternate|different) (?:day|date)\b/
const qualification = /\b(?:she|it|or|alias|aka|formerly|renamed|also known|says?|said|wrote|writes|quoted|alleged|supposedly|estimated|circa|around|about|approximately|probably|perhaps|exercise|in debt|in history)\b/
const shipPrefix = /\b(?:uss|usns|hms|hmcs|hmas|hmhs|rms|ss|mv|sv|fv|hmt)\b/g

// Require one affirmative dated sentence in the publisher's own visible prose.
// Neither the donor's wording nor a provider's summary enters this check.
function observation(html, u, brief) {
  const name = fold(brief.vessel)
  const blocks = articleBlocks(html, u, name)
  if (!blocks) return { problem: 'The publisher did not confirm this exact article address. The report stays private.' }
  const prefix = normalize(brief.vessel).match(shipPrefix)?.[0]
  let candidate
  for (const block of blocks) {
    const sentences = block.text
      .replace(/\b(?:U\.S\.S\.|H\.M\.S\.|R\.M\.S\.|S\.S\.|M\.V\.)(?=\s+[A-Z])/g, m => m.replaceAll('.', ''))
      .split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)
      .map(sentence => prose(sentence, name))
    block.text = sentences.join(' ')
    for (const sentence of sentences) {
      const words = normalize(sentence)
      const named = (' ' + words + ' ').includes(' ' + name + ' ')
      // Adverse statements can only veto. Never resolve a pronoun to supply a fact.
      if (correction.test(words) && date(words)) return
      if (!named && !subject.test(words) && !denial.test(words)) continue
      const day = date(words)
      if (named && block.eligible && (block.text.length > 5400 || (day && Number(day.slice(0, 4)) !== brief.year))) return
      const reading = named && block.eligible && eventReading(brief, sentence)
      if (!reading?.exact) {
        if (incident.test(words) && (day || denial.test(words) || /\b\d{4}\b.*\b\d{4}\b/.test(words))) return
        continue
      }
      const markers = words.match(shipPrefix) || []
      if (candidate || markers.length > 1 || (prefix && markers.length && markers[0] !== prefix) ||
          qualification.test(words) || /\bby (?:the )?(?:\d|[a-z]+ \d{1,2} )/.test(words) ||
          /\d\s*[-/]\s*\d|[“”"]/.test(sentence)) return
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
    `SELECT receipt,predicate,day,source,family,date(published/1000,'unixepoch') published
     FROM donation_active WHERE slug=? ORDER BY predicate,day,source`,
  ).bind(slug).all()
  const rows = new Map()
  const dates = new Map()
  for (const { receipt, predicate, day, source, family, published } of results) {
    if (!Object.hasOwn(events, predicate) || !/^\d{4}-\d\d-\d\d$/.test(day) ||
        !/^\d{4}-\d\d-\d\d$/.test(published) || !URL.canParse(source)) continue
    const u = new URL(source)
    const registered = registerSource(slug, source)
    const scan = scanSource(slug, source)
    if (scan ? family !== scan.family || predicate !== scan.predicate || day !== scan.day || source !== scanLink(scan)
      : registered ? family !== registered || predicate !== 'sinking'
      : publicLink(u) !== source || publisherSeries(u.hostname) !== family) continue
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
  if (!task || !(registerSource(task.slug, row.url) || scanSource(task.slug, row.url) || source(row.url, helpers))) return
  return { id, slug: task.slug, ...await statusFor(env, id, task, helpers) }
}

export async function publish(env, b, owner, helpers) {
  const { check, data, one, run, digest } = helpers
  check(typeof b.id === 'string' && /^[a-f0-9]{32}$/.test(b.id), 'Invalid receipt.')
  check(['publish', 'withdraw', 'status'].includes(b.action), 'Choose a publication action.')
  const row = await one(
    'SELECT task,url,outcome,summary,locator FROM donation_runs WHERE id=? AND owner=? AND keep_report=1', b.id, owner,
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
  const registered = registerSource(task.slug, row.url)
  const scan = scanSource(task.slug, row.url)
  let reading, family, link
  if (scan) {
    const current = await record(env, task.slug)
    check(current && current.year === task.year && current.name === task.name &&
      !JSON.parse(current.detail).redirect && matchesScan(scan, task, row.summary, row.locator),
      'This report did not match the reviewed page, vessel, event and day.', 422)
    check(await checkedPDF(scan).catch(() => false),
      'Could not confirm the original PDF edition. The report stays private.', 422)
    link = scanLink(scan)
    family = scan.family
    reading = { predicate: scan.predicate, day: scan.day, words: scan.hash, overlap: '[]' }
  } else if (registered) {
    const ship = await registerShip(env, task)
    reading = ship && await readRegister(ship, row.url, row.summary, digest)
    check(reading, 'The document, ship and sinking details did not match the checked edition. Your report stays private.', 422)
    family = registered
    link = row.url
  } else {
    const u = source(row.url, helpers)
    check(u, 'This source is not eligible for automatic checking.', 422)
    const brief = await catalogShip(env, task)
    check(brief, 'The catalog could not identify one ship for this year.', 422)
    reading = await direct(u, true, async (html, moved) => {
      // NOAA's trail page lacks a canonical tag and covers multiple vessels.
      // An exact edition pin covers the reviewed Monitor paragraph only.
      if (u.href === 'https://monitor.noaa.gov/obxtrail/') {
        if (moved || task.slug !== 'monitor-1862-e368a0c3b10a' || brief.year !== 1862 ||
            brief.vessel !== 'Monitor' ||
            await digest(html) !== '5727ee8ed0a9a7cc32159e0c7ea0a5aae7de567a038a2c452190daed1b4a5409')
          return { problem: 'The NOAA page or vessel changed. The report stays private.' }
        return { day: '1862-12-31', predicate: 'sinking', words: u.href, overlap: '[]' }
      }
      return observation(html, u, brief) ||
        { problem: 'No unambiguous passage matched. Look for one sentence naming the ship, event and full date. The report stays private.' }
    }).catch(() => null)
    check(reading, 'Could not read this page directly. Try again later. The report stays private.', 422)
    check(!reading.problem, reading.problem, 422)
    family = publisherSeries(u.hostname)
    link = publicLink(u)
  }
  check(!task.predicate || task.predicate === reading.predicate, 'The source describes a different event.', 422)
  check(!task.excludePublishers?.includes(family), 'Use an independent publisher for this check.', 409)
  await run(insert, task.slug, reading.predicate, reading.day, link, family,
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
        <a href="${escape(item.source)}" rel="nofollow noopener noreferrer">${escape(u.hostname)}${u.pathname === '/' ? ' (publisher)' : ''} ↗</a>${u.hostname === listHost ? ' · Loss date as listed in the 1919 register. The final sinking may have been later.' : ''}</li>`
    }).join('')}</ul></section>`
}
