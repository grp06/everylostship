// Independent trial reader. Only the requested public transcription is read.
// No catalog day, suspected cause, prior answer or other reader's output.
import { readFileSync } from 'node:fs'
import { DomUtils, parseDocument } from 'htmlparser2'

const volumes = new Map(
  ['1914-16', '1917', '1918'].map((period) => {
    const file = 'WW1LossesBrMS' + period + '.htm'
    return ['https://www.naval-history.net/' + file, period === '1917' ? 'merchant' : file]
  }),
)
const cache = new Map()
const cleanName = (name) => name.toUpperCase().replace(/[.']/g, '').replace(/\s+/g, ' ').trim()
const unresolved = (summary) => ({ outcome: 'unresolved', summary })

function load(file) {
  if (cache.has(file)) return cache.get(file)
  const html = new TextDecoder('windows-1252').decode(readFileSync('.staging/impact/' + file))
  const entries = []
  let heading
  for (const p of DomUtils.getElementsByTagName('p', parseDocument(html))) {
    const line = DomUtils.textContent(p).replace(/\s+/g, ' ').trim()
    if (/^[A-Z]+ 191[4-8]$/.test(line)) heading = line
    if (!heading || !line.includes('grt,')) continue
    // A paragraph is the smallest unit. Do not pull a date or cause from a
    // following paragraph when a row is truncated or a name spans two lines.
    const fields = line.replace(/(\d), ?(\d{3}grt,)/, '$1$2').split(', ')
    const name = fields.shift()
    const index = fields.findIndex((f) => /^\d{1,5}grt$/.test(f))
    if (index < 0 || index > 1 || fields.some((f, i) => i !== index && /grt\b/.test(f))) continue
    const tons = parseInt(fields[index], 10)
    const details = fields.slice(index + 1)
    if (/^defensively[- ]armed$/.test(details[0])) details.shift()
    entries.push({ name, tons, heading, date: details.shift(), details })
  }
  cache.set(file, entries)
  return entries
}

// Require an unqualified sinking clause, not an attack, damage, a vessel
// type such as a torpedo boat, or a guess about a missing ship.
const causes = [
  [
    /^(?:torpedoed without warning and sunk by submarine|sunk by torpedo(?:es)?)$/,
    'torpedo',
    'a torpedo sinking',
  ],
  [/^sunk by (?:submarine )?gunfire$/, 'gunfire', 'a sinking by gunfire'],
  [/^mined and sunk$/, 'mine', 'a mine sinking'],
  [/^sunk by bombs?$/, 'bomb', 'a sinking by explosives, with no delivery method inferred'],
  [/^captured by submarine and scuttled$/, 'scuttled', 'scuttling after capture'],
]
const calendar = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export function read({ name, tons, year, source }) {
  const file = volumes.get(source)
  if (!file) return unresolved('This document is outside the three cached British merchant loss lists.')
  const matches = load(file).filter(
    (entry) =>
      entry.heading.endsWith(' ' + year) &&
      entry.tons === Number(tons) &&
      cleanName(entry.name) === cleanName(name),
  )
  if (matches.length !== 1)
    return unresolved(
      'The assigned loss list did not yield one unique entry matching name, year and gross tonnage.',
    )
  const entry = matches[0]
  const date = new Date(entry.date + ' 00:00 UTC')
  if (
    !Number.isFinite(+date) ||
    calendar.format(date) !== entry.date ||
    !entry.date.toUpperCase().endsWith(' ' + entry.heading) ||
    entry.details.some((text) => /\b191\d\b|\?/.test(text))
  )
    return unresolved(
      'The matching entry has an incomplete, inconsistent or ambiguous loss date. Check another record.',
    )
  const readings = causes.filter(([pattern]) => entry.details.some((field) => pattern.test(field)))
  if (readings.length !== 1)
    return unresolved(
      'The matching ship has no single clear sinking method in the clauses this reader can interpret.',
    )
  const [, method, description] = readings[0]
  return {
    outcome: 'lead',
    summary:
      'The 1919 British loss list reports ' +
      description +
      ' on ' +
      entry.date +
      ' for the matching ' +
      entry.tons +
      ' gross ton vessel. This is a transcription of an uncorrected list.',
    url: source,
    locator: entry.heading + ', ' + entry.name + ', ' + entry.tons + ' gross tons',
    reading: { method, day: date.toISOString().slice(0, 10) },
    share: true,
  }
}
