// Local repeatability check. Synthetic distinct passages in a different town.
// Wall-clock values are diagnostics, never a flaky pass threshold.
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker from '../worker/index.js'
import { client, documents, owner, book, initial } from './coast-flow.js'
const DB = database(),
  db = DB.db
const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
const original = globalThis.fetch
try {
  globalThis.fetch = async (url) => new Response(documents.get(url))
  const a = await owner(call, { share: true })
  await a.save(initial)
  const url = book + '&question=cb-barge'
  const before = await call(url)
  db.exec(`INSERT INTO coast_tasks(id,run,question,method,started,finished)
  SELECT 'else',run,'pc-history','fixture',0,1 FROM coast_tasks LIMIT 1`)
  const passage = db.prepare("INSERT INTO coast_passages SELECT ?,source,?,'[]' FROM coast_passages LIMIT 1")
  const note =
    db.prepare(`INSERT INTO coast_notes(id,task,retry,payload_hash,created,state,kind,passage,origin,gap,dedup,private_json,event,craft)
  VALUES(?,'else',?,'x',0,'matched','fact',?,'test','identity',?,'{"excerpt":"synthetic"}','grounding','barge')`)
  const publish = db.prepare('INSERT INTO coast_publications(note) VALUES (?)')
  let count = 0
  for (const n of [0, 1000, 5000]) {
    db.exec('BEGIN')
    for (; count < n; count++) {
      const id = 'bench-' + count
      passage.run(id, id)
      note.run(id, id, id, id)
      publish.run(id)
    }
    db.exec('COMMIT')
    const times = []
    for (let j = 0; j < 11; j++) {
      const start = performance.now()
      const result = await call(url)
      times.push(performance.now() - start)
      assert.deepEqual(result, before)
    }
    console.log(n, 'other-area facts, median ms', times.sort((a, b) => a - b)[5].toFixed(2))
  }
} finally {
  globalThis.fetch = original
  db.close()
}
