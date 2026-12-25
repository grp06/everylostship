import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { join, relative, sep, isAbsolute } from 'node:path'
import { realpathSync, readFileSync as read, writeFileSync } from 'node:fs'
import { namesakes } from '../../worker/campaign-names.js'
import { incidentLabels } from '../../worker/campaign-prose.js'
import { agree, readTable } from './returns.mjs'
import { normalize } from '../../worker/evidence.js'
import assert from 'node:assert/strict'

export const hash = (s) => createHash('sha256').update(s).digest('hex')
const load = (p) => JSON.parse(read(p))
const key = (r) => r.year + '-' + r.number
// Whitelist the wording of one first line only. An "in" expression
// never becomes a sinking, a position or evidence of any stage.

const letters = /[a-z]/i
const safeWater = /^(in the|in) ([a-z]+(?: [a-z]+){0,4})$/
const waters = new Map([...incidentLabels()].filter(([, [kind]]) => kind === 'water'))
const junk = /^[.·•'’,!:| ]+$/
export function compassCell(frame, row) {
  if (row?.status !== 'named' || !Array.isArray(frame?.items)) return
  const { row: y, column: x } = row
  if (!Number.isSafeInteger(y) || !Number.isSafeInteger(x) || x < 739 || x > 954 || y < 94 || y > 1630) return
  const all = frame.items
  if (
    !all.every(
      (w) =>
        w &&
        typeof w.word === 'string' &&
        w.word.length <= 250 &&
        [w.x, w.y, w.end, w.h].every(Number.isSafeInteger) &&
        w.x >= 0 &&
        w.end >= w.x &&
        w.h >= 0,
    )
  )
    return
  const same = all
    .filter((w) => Math.abs(w.y - y) <= 7 && w.x >= x - 226 && w.x < x - 25)
    .sort((l, r) => l.x - r.x)
  if (!same.length || same.length > 18 || same.some((w) => !letters.test(w.word) && !junk.test(w.word)))
    return
  const words = same.filter((letter) => letters.test(letter.word))
  if (!words.length || words.length > 9) return
  const start = words[0],
    end = words.at(-1)
  if (start.x < x - 220 || start.x > x - 168 || end.end > x - 16) return
  const ink = words
    .map((w) => w.word.trim().replace(/[.·•'’,!|: ]+$/, ''))
    .join(' ')
    .trim()
  if (!/^[a-zA-Z ]{4,50}$/.test(ink)) return
  const text = normalize(ink)
  // No fuzzy spelling or nearest label. The only repair is removing
  // non-letters outside a complete expression. Internal dots are ambiguous.
  const m = safeWater.exec(text)
  if (!m) return
  const value = waters.get(m[2])
  if (!value || normalize(value[1]) !== m[2]) return
  if (
    words.some(
      (w, i) =>
        w.end <= w.x ||
        w.h < 5 ||
        w.h > 23 ||
        w.end - w.x > 202 ||
        (i > 0 && (w.x - words[i - 1].end > 19 || w.x < words[i - 1].end - 6)),
    )
  )
    return
  if (
    all.some(
      (w) =>
        w.x < x - 38 && w.end > x - 193 && Math.abs(w.y - y) < 10 && !junk.test(w.word) && !words.includes(w),
    )
  )
    return
  if (Math.max(...words.map((w) => w.y)) - Math.min(...words.map((w) => w.y)) > 6) return
  return { relation: m[1], wording: value[1], begin: start.x, finish: end.end }
}
export function together(a, b, l, r) {
  if (
    !a ||
    !b ||
    ![
      a.begin,
      a.finish,
      b.begin,
      b.finish,
      l?.row,
      l?.column,
      l?.nameStart,
      r?.row,
      r?.column,
      r?.nameStart,
    ].every(Number.isSafeInteger) ||
    a.relation !== b.relation ||
    a.wording !== b.wording ||
    Math.abs(a.begin - b.begin) > 13 ||
    Math.abs(a.finish - b.finish) > 25 ||
    Math.abs(l.row - r.row) > 12 ||
    Math.abs(l.column - r.column) > 23 ||
    Math.abs(l.nameStart - r.nameStart) > 21
  )
    return
  return [b.relation, 'water', b.wording]
}

export function frameKeys(db, folder) {
  const prior = new Set(
    db
      .prepare(
        "SELECT s.year,c.number FROM subject s JOIN citation c ON c.subject=s.id AND c.basis='ocr_candidate' JOIN opportunity o ON o.subject=s.id AND o.priority='A'",
      )
      .all()
      .map(key),
  )
  assert.equal(prior.size, 473)
  const later = load(join(folder, 'year-study', 'undisclosed.json'))
  assert.equal(later.length, 738)
  for (let r of later) prior.add(key(r))
  assert.equal(prior.size, 846)
  const ids = new Set(load('research/campaign/reserve-checks.json').map((m) => m.key))
  for (const file of ['cohort', 'fixed', 'waters']) {
    const fileIDs = Object.values(load('research/campaign/' + file + '.json')).flat()
    for (const id of fileIDs) ids.add(id)
  }
  // Same eligibility screen as reserve.mjs. Block the entire page of any
  // previously located row, including every old masked reader and test.
  const all = db
    .prepare(
      `SELECT coalesce(o.key,'record-'||s.slug) key,s.slug,s.name,s.year,c.number,c.edition,
 s.status FROM subject s JOIN citation c ON c.subject=s.id AND c.basis='ocr_candidate'
 JOIN citation d ON d.subject=s.id AND d.basis='list'
 JOIN edition e ON e.id=d.edition JOIN document m ON m.id=e.document AND m.collection='wiki'
 LEFT JOIN opportunity o ON s.id=o.subject
 WHERE (s.year<1914 OR s.year BETWEEN 1919 AND 1938 OR s.year>=1946)
 AND s.cause IN ('foundered','wrecked/aground','collision','fire/explosion') ORDER BY 1`,
    )
    .all()
  const eligible = all.filter((r) => !prior.has(key(r)) && !ids.has(r.key))
  assert.equal(new Set(eligible.map((t) => t.key)).size, eligible.length)
  assert.equal(eligible.length, 820)
  assert.equal(new Set(eligible.map(key)).size, 365)
  const used = new Set()
  const chosen = []
  // Prefer the prespecified period under test and exclude ambiguous names
  // again after transcription when no proper catalog match is possible.
  for (let z of eligible) {
    if (z.year >= 1939 || /^(?:us[sc]|u s s|hms|hmcss?|hmas|hmt|rms|sms|ijn|usns)\b/i.test(z.name)) continue
    used.add(key(z))
    chosen.push(z)
  }
  assert.equal(chosen.length, 407)
  assert.equal(used.size, 152)
  assert.equal(
    hash(JSON.stringify(chosen.map((z) => z.key))),
    '63c10197d045997af87a168e413eeffdb213d2287b0c072548c082c1de96ed04',
  )
  return { keys: chosen, pages: used }
}

export async function loadSet(folder, open = false) {
  const db = new DatabaseSync('index.sqlite', { readOnly: true }),
    index = { all: (s, ...args) => db.prepare(s).all(...args) }
  const groups = { past: load(join(folder, 'context-test', 'pending.json')), dry: [], sealed: [] }
  const blocked = new Set([
    ...groups.past.map((x) => x.subject),
    ...load('research/campaign/reserve-checks.json').map((x) => x.key),
  ])
  const ref = frameKeys(db, folder)
  const stats = {}
  const tally = (id, what) => (((stats[id] ??= {})[what] ??= 0), stats[id][what]++)
  const readGroup = async (id, items) => {
    let stem = id === 'initial' ? '' : 'year-study'
    const excluded = join(folder, stem)
    for (const record of items) {
      const { key: subject, year, number: page, name: identity } = record
      if (
        blocked.has(subject) ||
        record.area ||
        year >= 1939 ||
        /^(?:us[sc]|u s s|hms|hmcss?|hmas|hmt|rms|sms|ijn|usns)\b/i.test(identity)
      )
        continue
      tally(id, 'eligible')
      const [a, b] = ['pages', 'vision'].map((t) => load(join(excluded, t, year + '-' + page + '.json')))
      const [u, v] = [a, b].map((z) => readTable(z, identity, incidentLabels()))
      const matched = agree(u, v)
      if (matched.status !== 'locator') {
        tally(id, matched.status)
        continue
      }
      tally(id, 'locator')
      if (matched.area) {
        tally(id, 'existing')
        continue
      }
      const expected = together(compassCell(a, u), compassCell(b, v), u, v)
      if (!expected) continue
      tally(id, 'candidate')
      const title = Math.max(
        ...b.items
          .filter(
            (w) =>
              Math.abs(w.x - v.column) <= 9 &&
              v.row - w.y > 12 &&
              w.word.toLowerCase().replace(/[^a-z]/g, '') === 'date',
          )
          .map((o) => o.y),
      )
      if (!Number.isSafeInteger(title)) continue
      const job = {
        subject,
        year,
        page,
        row: v.row,
        left: v.nameStart,
        column: v.column,
        title,
        expected,
        block: id,
        position: matched.row,
        identity,
      }
      if (id === 'sealed') {
        const { incomplete, results } = await namesakes(index, { vessel: identity, year, slug: record.slug })
        if (
          incomplete ||
          results.some((v) => v.year === year) ||
          /uncertain|unknown|unclear|doubtful|unconfirmed/i.test(record.status || '') ||
          /[?]|(?:^| )(?:unknown|unnamed|unidentified|unidentified ship|wreck|record|wreckage|unconfirmed|uncertain|undetermined|unidentified vessel)(?: |$)/i.test(
            identity,
          )
        ) {
          tally(id, 'ambiguous')
          continue
        }
      }
      groups[id].push(job)
    }
  }
  groups.initial = []
  for (const id of ['pilot', 'development', 'hold'])
    await readGroup('initial', load(join(folder, 'predictions-' + id + '.json')))
  await readGroup('dry', load(join(folder, 'year-study', 'undisclosed.json')))
  if (open) await readGroup('sealed', ref.keys)
  for (let [id, d] of Object.entries(groups))
    if (d.length) console.log(id, d.length, hash(JSON.stringify(d)), stats[id] || '')
  console.log('frame', ref.keys.length, ref.pages.size, hash(JSON.stringify(ref.keys.map((x) => x.key))))
  return groups
}
if (import.meta.main) {
  const [root, flag] = process.argv.slice(2)
  assert(
    isAbsolute(root) &&
      relative(realpathSync('.'), realpathSync(join(root, 'line-study'))).startsWith('..' + sep),
  )
  const sealed = flag === '--sealed',
    groups = await loadSet(root, sealed)
  const order = (sealed ? groups.sealed : groups.initial.concat(groups.dry)).sort((a, b) =>
    hash('baseline-anchored-1/' + a.subject).localeCompare(hash('baseline-anchored-1/' + b.subject)),
  )
  const jobs = order.map(({ year, page, row, left, column, title }, n) => [
    n + (sealed ? 200 : 100),
    year,
    page,
    row,
    left,
    column,
    title,
  ])
  console.log('targets', order.length, hash(JSON.stringify(jobs)))
  if (flag === '--pack' || sealed)
    for (const [suffix, o] of [
      ['jobs', jobs],
      ['nominations', order],
    ])
      writeFileSync(
        join(root, 'line-study', (sealed ? 'sealed' : 'demo') + '-' + suffix + '.json'),
        JSON.stringify(o),
        { mode: 0o600, flag: 'wx' },
      )
}
