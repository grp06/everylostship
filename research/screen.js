// Offline, deterministic screen. The answer and the editorial write-ups are not search inputs.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { losses } from '../public/inventory.js'
import { normalize } from '../worker/evidence.js'

const folder = process.argv[2]
if (!folder) throw Error('Pass a directory with the verified annual OCR files. See research/README.md.')
const years = new Map()
for (const line of readFileSync(new URL('years.txt', import.meta.url), 'utf8')
  .trim()
  .split('\n')) {
  const [year, hash] = line.split(' ')
  const bytes = readFileSync(join(folder, year + '.txt'))
  if (createHash('sha1').update(bytes).digest('hex') !== hash)
    throw Error('File differs from archive manifest for ' + year)
  years.set(+year, ' ' + normalize(bytes.toString('utf8')) + ' ')
}
function hits(text, term) {
  const value = normalize(term)
  // The returns often split thousands into two columns, e.g. "4 016".
  const variants = /^\d{4,6}$/.test(value)
    ? [value, value.slice(0, -3) + ' ' + value.slice(-3)]
    : [value]
  return variants.flatMap((s) =>
    [...text.matchAll(new RegExp(' ' + s + '(?= )', 'g'))].map((x) => x.index),
  )
}
const screen = losses.map(({ id, year, anchors }) => {
  const text = years.get(year)
  const counts = anchors.map((term) => ({ term, count: hits(text, term).length }))
  return {
    id,
    counts,
    any: counts.some((x) => x.count),
    rare: counts.some((x) => x.count >= 1 && x.count <= 3),
  }
})

// Calibrate retrieval with known rows. Each input uses the year built, gross
// tonnage and a word from a different column. Only check names after retrieval.
// A narrow window prevents searches from combining widely separated rows.
const positive = [
  [[1974, 1844, 'Ujina'], 'Futaba'],
  [[1965, 947, 'Fushiki'], 'Hakuyo Maru'],
  [[1962, 651, 'Himeji'], 'Sumiho Maru'],
  [[1963, 123, 'Guernsey'], 'Younick'],
  [[1948, 978, 'Buenaventura'], 'Carib Express'],
]
const controls = positive.map(([terms, name], i) => {
  const text = years.get(1976)
  const find = ([built, tonnage, clue]) =>
    hits(text, String(built)).filter((at) => {
      const window = text.slice(at, at + 122)
      return window.startsWith(' ' + built + ' ' + tonnage + ' ') && hits(window, clue).length
    })
  const results = find(terms)
  const correct =
    results.length === 1 && text.slice(results[0] - 28, results[0]).includes(normalize(name))
  const mixed = [...terms.slice(0, 2), positive[(i + 1) % positive.length][0][2]]
  return { name, correct, decoyHits: find(mixed).length }
})
console.log(
  JSON.stringify(
    {
      years: years.size,
      screened: screen.length,
      any: screen.filter((x) => x.any).length,
      rare: screen.filter((x) => x.rare).length,
      controls,
      screen,
    },
    null,
    2,
  ),
)
