// Fixed before the first field question. Library area selects the population,
// never the reference answer. Catalog year is a search key only.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('.', import.meta.url))
const hash = (s) => createHash('sha256').update(s).digest('hex')
const archive = new DatabaseSync('index.sqlite', { readOnly: true })
const seen = new Set()
for (const name of [
  'lakes',
  'cohort',
  'fixed',
  'inquiries',
  'inquiries-next',
  'press',
  'paired-registers',
  'scan-checks',
  'museum-readings',
  'inquiry-followup',
  'inquiry-readings',
  'water-results',
  'waters',
  'unseen-areas',
  'issue-sample',
  'reserve-checks',
  'issue-results',
  'scan-readings',
  'register-results',
]) {
  try {
    const data = readFileSync(root + name + '.json', 'utf8')
    for (const match of data.matchAll(/"(?:gap|record|compare|case)-[a-z0-9-]{6,115}"/g))
      seen.add(match[0].slice(1, -1))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
}
// Read only the safe public catalog projection. The underlying index has an
// identical catalog slug. Broad collection membership is not a vote.
const pinned = gunzipSync(readFileSync('public/data/wiki.csv.gz')).toString()
const source = archive
  .prepare(
    `select s.slug,s.name,s.date,s.year,s.cause,s.status,coalesce(o.key,'record-'||s.slug) key
 from subject s join citation c on c.subject=s.id join edition e on c.edition=e.id
 join document d on d.id=e.document left join opportunity o on o.subject=s.id
 where s.kind='catalog' and c.basis='catalog' and d.collection='wiki'
 and exists(select 1 from interpretation i where i.subject=s.id and i.area='North Pacific') order by s.slug`,
  )
  .all()
const included = new Set(pinned.split('\n').map((row) => row.split(',')[0]))
const names = new Map()
for (const rec of archive
  .prepare(
    "SELECT lower(name) name,year,count(*) n from subject where kind='catalog' group by lower(name),year",
  )
  .all())
  names.set(rec.name + '|' + rec.year, rec.n)
archive.close()
const allowable = source.filter(
  (x) =>
    included.has(x.slug) &&
    /^[A-Z][A-Za-z'’. -]{8,49}$/.test(x.name) &&
    x.year >= 1985 &&
    x.year <= 2018 &&
    /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') &&
    !x.date.endsWith('-01-01') &&
    ['wrecked/aground', 'foundered', 'collision', 'fire/explosion'].includes(x.cause) &&
    x.name.includes(' ') &&
    !/\b(?:and|with|platform|pontoon|unidentified|unknown|various|vessel|wreck|unconfirmed|boat|two|hms[a-z]*|uss|uscg[a-z]*|usn[a-z]*|army|naval|hmcs|iap|ijn|kms|fns|hm[bw]s|rfa|frigate|hmas|patrol|navy|military|submarine|destroyer|warship|minesweeper)\b/i.test(
      x.name,
    ) &&
    !x.status &&
    !seen.has(x.key) &&
    names.get(x.name.toLowerCase() + '|' + x.year) === 1,
)
const keys = allowable
  .map((x) => x.key)
  .sort((a, b) => hash('open-water:casualties:1:' + a).localeCompare(hash('open-water:casualties:1:' + b)))
assert.equal(keys.length, new Set(keys).size)
assert.ok(keys.length >= 58)
const selection = { pilot: keys.slice(0, 10), trial: keys.slice(10, 46), future: keys.slice(46) }
const bytes = JSON.stringify(selection, null, 2) + '\n'
if (process.argv[2] === '--check') assert.equal(bytes, readFileSync(root + 'pacific.json', 'utf8'))
else writeFileSync(root + 'pacific.json', bytes)
console.log({
  catalogRows: source.length,
  eligible: keys.length,
  selected: 46,
  questions: hash(bytes),
  edition: hash(pinned),
})
