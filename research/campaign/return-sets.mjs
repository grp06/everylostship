import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
export const hash = (x) =>
  createHash('sha256')
    .update('register-v1/' + x)
    .digest('hex')
const previous = new Set(
  ['cohort', 'fixed'].flatMap((a) =>
    Object.values(JSON.parse(readFileSync(new URL(a + '.json', import.meta.url)))).flat(),
  ),
)
export function returnSets(db) {
  const pool = db
    .prepare(
      `SELECT o.key,s.name,s.year,c.number,d.original,c.edition
FROM opportunity o JOIN subject s ON o.subject=s.id JOIN citation c ON c.subject=s.id
 JOIN edition e ON e.id=c.edition JOIN document d ON e.document=d.id
WHERE o.priority='A' AND c.basis='ocr_candidate' ORDER BY o.key`,
    )
    .all()
  assert.equal(pool.length, 877)
  assert.equal(new Set(pool.map((o) => o.key)).size, pool.length)
  for (const row of pool) {
    assert.equal(row.original, 'https://archive.org/download/HECCR1890/' + row.year + '.pdf')
    row.page = row.year + '-' + row.number
  }
  // Hold out *whole pages*, including their layouts. Keep the pilot,
  // existing library readings and previously used agent cases separate.
  const knownPages = new Set([
    '1906-14',
    '1914-11',
    ...pool.filter((o) => previous.has(o.key)).map((o) => o.page),
  ])
  const eligible = Array.from(new Set(pool.map((o) => o.page))).filter((x) => !knownPages.has(x))
  eligible.sort((a, b) => (hash(a) < hash(b) ? -1 : 1))
  assert(eligible.length > 300)
  const hold = new Set(eligible.slice(0, 248))
  return {
    pilot: pool.filter((o) => knownPages.has(o.page)),
    development: pool.filter((o) => !knownPages.has(o.page) && !hold.has(o.page)),
    hold: pool.filter((o) => hold.has(o.page)),
  }
}
