// Repeat the protocol test without authentication, external writes or inference.
// Optional live mode still uses a local worker and only reads approved archives.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import worker from '../worker/index.js'
import { database } from './local.js'
import { client } from './coast-flow.js'
import { voyage } from './discovery-flow.js'
import { read, file, note, history } from './readings-flow.js'
import { createInterface } from 'node:readline'
import { parliamentary } from '../worker/evidence.js'

assert(
  process.argv.includes('--live'),
  'Pass --live to read four public documents. No writes outside the test database.',
)
const DB = database(),
  CATALOG = database()
for (const [name, file] of Object.entries({
  world: 'World.sqlite',
  atlasdb: 'Atlas.sqlite',
  pages: 'edition.sqlite',
})) {
  assert.ok(existsSync(file), 'Run from the full edition with ' + file)
  CATALOG.db.prepare('ATTACH DATABASE ? AS ' + name).run(file)
}
const env = { DB, CATALOG, WORLD_INDEX: true, PACKED: true, AUTH_MODE: 'legacy-test' }
const call = client((url, init) => worker.fetch(new Request(url, init), env))

// With --review a read-only client may supply paragraph choices via stdin.
// Keep every credential, assignment ID, URL selection and write in this harness.
const review = process.argv.includes('--review') ? createInterface({ input: process.stdin }) : null
const replies = review?.[Symbol.asyncIterator]()
const plan = [
  ['https://www.maritimetas.org/whats/exhibitions/tasman-bridge-disaster-50-years', 1],
  [
    'https://knowledge.aidr.org.au/resources/maritimecoastal-lake-illawarra-sinking-and-tasman-bridge-collapse-1975',
    1,
  ],
  ['https://tasports.com.au/news/50th-anniversary-hobarts-tasman-bridge-disaster', 6, 4],
  [parliamentary, 1],
]
const saved = []
let last
for (const [i, [url, primary, context]] of plan.entries()) {
  const owner = (await call('/api/join', null, {}, 201)).key
  const account = (path, b, status) => call(path, owner, b, status)
  const reader = await voyage(call, account, {
    scope: { lat: -42.89, lon: 147.33, radiusKm: 10 },
    mode: ['blind', 'extend', 'challenge', 'extend'][i],
  })
  const wf = reader.task.workflow
  // Blind readers bring their own source. Only later readers receive suggestions.
  if (i === 0) assert.deepEqual(wf.sources, [])
  else assert(wf.sources.some((s) => s.url === url))
  assert(!wf.sources.some((s) => plan.slice(0, i).some(([used]) => s.url === used)))
  if (i) {
    assert.equal(wf.followUp.status, i === 1 ? 'needs another account' : 'date overlap')
    assert.equal(wf.history.threads[0].sources.length, i)
    assert.equal(wf.followUp.avoid.length, i)
  } else assert.equal(wf.history, undefined)
  const page = await read(call, reader, url)
  const defaults = {
    kind: i === 3 ? 'reference' : 'reading',
    primary,
    context,
    anchor: 'Hobart',
    craft: 'bulk carrier',
    vessel: 'Lake Illawarra',
    reasoning: 'Evaluate the dated incident separately from the date of any later legislation.',
  }
  let choice = defaults
  if (review) {
    console.log(
      JSON.stringify({
        mode: reader.task.mode,
        followUp: wf.followUp?.prompt,
        prior: wf.history?.threads.map((t) => ({
          vessel: t.vessel,
          craft: t.craft,
          anchor: t.anchor,
          status: t.status,
          accounts: t.sources.map((s) => [s.archive, s.day, s.signal]),
        })),
        passages: page.passages,
      }),
    )
    const reply = await replies.next()
    assert.ok(!reply.done, 'No review supplied')
    choice = JSON.parse(reply.value)
    assert(
      ['reading', 'reference'].includes(choice.kind),
      'Reviewer declined or could not support this document',
    )
  }
  const body =
    choice.kind === 'reference'
      ? {
          kind: 'reference',
          url,
          version: page.version,
          primary: choice.primary,
          qualification: 'incomplete',
          subject: wf.followUp?.subject,
          reasoning: choice.reasoning,
          retry: 'ref-trial-01',
        }
      : note(page, {
          craft: choice.craft,
          vessel: choice.vessel,
          anchor: choice.anchor,
          primary: choice.primary,
          ...(choice.context != null ? { context: choice.context } : {}),
          reasoning: choice.reasoning,
        })
  const rec = await file(call, reader, body)
  assert.ok(rec.finished)
  assert.equal(rec.posted, i === 0 ? undefined : true)
  assert.equal(DB.db.prepare('SELECT count(*) n FROM reading_sources').get().n, Math.min(i + 1, 3))
  assert.deepEqual(await file(call, reader, body), rec)
  assert.equal((await account('/api/coast/me', {})).points, 0)
  assert.equal(rec.state, i === 3 ? 'reference_only' : 'matched')
  saved.push({ reader, id: rec.id })
  last = await history(call, reader)
  assert(!JSON.stringify(last).includes(body.reasoning))
}
review?.close()
const thread = last.threads[0]
assert.equal(last.threads.length, 1)
assert.equal(thread.status, 'date overlap')
assert.equal(thread.references.length, 1)
assert.equal(thread.references[0].citation, parliamentary)
assert.deepEqual(
  thread.sources.map((x) => x.day),
  Array(3).fill('1975-01-05'),
)
assert.deepEqual(thread.sources.map((x) => x.signal).sort(), ['collision', 'collision', 'sinking'])
assert.equal(DB.db.prepare('SELECT count(*) AS n FROM coast_progress WHERE advanced=1').get().n, 0)
for (const { reader, id } of saved.slice(0, 3)) await reader.share(id, false)
assert.equal(DB.db.prepare('SELECT count(*) AS n FROM research_public').get().n, 0)
for (const { reader, id } of saved.slice(0, 3)) await reader.share(id, true)
assert.equal((await history(call, saved[0].reader)).threads[0].references.length, 1)
assert.deepEqual(DB.db.prepare('PRAGMA foreign_key_check').all(), [])
console.log(
  'PASS four local accounts, three dated passages, one document pointer, zero points, no confirmed locations, retries, withdrawal and restoration.',
)
