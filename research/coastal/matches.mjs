// Recheck the manually selected references against the packed, read-only
// catalogue. Similar spellings alone cannot create links. The notes record
// the incident reviewed, including which date was used for namesakes.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { record } from '../../worker/library.js'

const load = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)))
const rows = readdirSync(new URL('sources/', import.meta.url)).flatMap((f) => load('sources/' + f))
const links = Object.entries(load('matches.json'))
const db = new DatabaseSync(process.env.CATALOG_FILE || 'edition.sqlite', { readOnly: true })
const env = {
  PACKED: true,
  CATALOG: { prepare: (sql) => ({ bind: (...args) => ({ first: () => db.prepare(sql).get(...args) }) }) },
}
const name = (s) =>
  s.normalize('NFD')
    .toLowerCase()
    .replace(/^(ss|rms|mv|hms|hmas|uss|st\.) /, '')
    .replace(/[^a-z0-9]/g, '')

try {
  for (const [url, { slug, reason }] of links) {
    const sources = rows.filter((r) => r.url === url)
    assert.equal(sources.length, 1, url)
    const [{ vessel, year }] = sources
    const row = await record(env, slug)
    assert.equal(row?.year, year, slug)
    const detail = JSON.parse(row.detail)
    assert.ok(!detail.redirect && detail.sources.length, slug)
    const date = reason.split(' · ')[0]
    assert.ok(detail.sources.some((s) => s.date === date), slug)
    // Two reviewed exceptions: a shortened name and a collision entry.
    const a = name(vessel)
    const b = name(row.name)
    assert.ok(
      a === b ||
        (a === 'saojose' && b === 'saojosepaqueteafrica') ||
        (a === 'donapaz' && b === 'donapazvector'),
      slug,
    )
  }
} finally {
  db.close()
}
console.log(links.length, 'sources linked to', new Set(links.map(([, row]) => row.slug)).size, 'catalogue entries')
