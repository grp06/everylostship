import { strict as assert } from 'node:assert'
import { DatabaseSync } from 'node:sqlite'
import { registerTerm, registerBase, early } from '../../worker/campaign-names.js'
const db = new DatabaseSync(process.argv[2] || 'index.sqlite', { readOnly: true })
const keys = new Set(early)
const groups = new Map()
let n = 0,
  without = 0
const sizes = new Map()
for (const row of db
  .prepare(
    `SELECT s.name,s.year,s.slug,o.key FROM subject s LEFT JOIN opportunity o ON o.subject=s.id WHERE s.kind='catalog' AND s.year IS NOT NULL`,
  )
  .iterate()) {
  n++
  if (!row.key) without++
  const term = registerTerm(row.name)
  const prefix = registerBase(term) + '-' + row.year + '-'
  if (!row.slug.startsWith(prefix))
    assert.ok(keys.delete(row.slug), 'Update the namesake lookup for ' + row.slug)
  sizes.set(prefix, (sizes.get(prefix) || 0) + 1)
  const groupKey = term + '#' + row.year
  let group = groups.get(groupKey)
  if (!group) groups.set(groupKey, (group = { questions: 0, n: 0 }))
  if (row.key) group.questions++
  group.n++
}
assert.equal(keys.size, 0)
const count = {
  subjects: n,
  withoutQuestion: without,
  sameNameYear: 0,
  missedAmongQueued: 0,
  missedWithoutQueue: 0,
  max: 0,
}
for (const { n, questions } of groups.values())
  if (n > 1) {
    count.sameNameYear += n
    count.max = Math.max(count.max, n)
    if (questions === 1) count.missedAmongQueued++
    count.missedWithoutQueue += n - questions
  }
assert.ok(
  [...sizes.values()].reduce((a, b) => Math.max(a, b), 0) * 3 + early.length < 128,
  'Check namesake overflow on this edition.',
)
console.log(JSON.stringify(count))
db.close()
