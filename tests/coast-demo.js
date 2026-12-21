// Entirely offline. Only a fresh, in-memory database is mutated.
// Optional VACUUM INTO creates a new sample file and cannot replace existing data.
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker from '../worker/index.js'
import { book, client, documents, hypothesisFlow } from './coast-flow.js'

import { investigation } from './research-flow.js'
const DB = database()
const original = globalThis.fetch
try {
  globalThis.fetch = async (url) => {
    assert(documents.has(url), 'Unexpected archive request')
    return new Response(documents.get(url))
  }
  const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
  const people = ['Observer', 'Connector', 'Reviewer']
  const verify = async (key, id) => {
    const user = (await call('/api/me', key, {})).challenge.split('/').at(-1)
    DB.db.prepare('UPDATE people SET github_id=?, alias=? WHERE id=?').run(id, people[id - 1], user)
  }
  const advanced = process.argv.includes('--research')
  const filename = process.argv.slice(2).find((arg) => arg !== '--research')
  if (advanced) {
    const setIdentity = async (key, id) => {
      const user = (await call('/api/me', key, {})).challenge.split('/').at(-1)
      DB.db
        .prepare('UPDATE people SET github_id=?,alias=? WHERE id=?')
        .run(id, ['Observer', 'Researcher', 'Reviewer'][id - 871], user)
    }
    const { origin, b, c } = await investigation(call, documents, setIdentity)
    const report = await call(book + '&question=cb-barge')
    console.log('Synthetic observations and claims. No external calls.')
    console.table(report.memory.queue.map(({ predicate, status }) => ({ predicate, status })))
    console.table(report.memory.items.map(({ predicate, object, stance }) => ({ predicate, object, stance })))
    console.log(
      'Researcher XP',
      (await b.log()).expeditionXP,
      'Observer XP',
      (await origin.log()).expeditionXP,
    )
    await c.close()
  } else {
    const { a, h, b } = await hypothesisFlow(call, verify, documents)
    const snapshot = await call(book)
    console.log('Fixture only. All records, names, contributors and evidence are simulated.')
    console.table(
      snapshot.notes.toReversed().map((n) => ({
        by: n.byline,
        kind: n.kind,
        reading: n.relation || n.event,
        state: n.state,
        next: n.gap,
      })),
    )
    const scores = await Promise.all([a, h, b].map(async (user) => (await user.log()).points))
    console.log(
      'Initial hypothesis credit 0. Final totals',
      Object.fromEntries(people.map((p, i) => [p, scores[i]])),
    )
    console.log('Questions advanced', snapshot.progress.filter((p) => p.advanced).length)
  }
  if (filename) {
    DB.db.exec('UPDATE runs SET stopped=1')
    DB.db.prepare('VACUUM INTO ?').run(filename)
    console.log('Saved synthetic SQLite database', filename)
  }
} finally {
  globalThis.fetch = original
  DB.db.close()
}
