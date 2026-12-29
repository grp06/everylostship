import { verifyGoogle, apply as migrate } from './google-d1.js'
// Optional, offline runtime test. Use Miniflare and esbuild from a local Wrangler install.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { client, documents, handoff, hypothesisFlow, owner, initial, recovery, book } from './coast-flow.js'
import { investigation } from './research-flow.js'
const require = createRequire(import.meta.url)
const localModule = (name) =>
  require(process.env.ELS_RUNTIME_MODULES ? resolve(process.env.ELS_RUNTIME_MODULES, name) : name)
const { Miniflare, convertV4MiniflareOptions } = localModule('miniflare')
const { buildSync } = localModule('esbuild')
const bundle = buildSync({
  entryPoints: ['worker/index.js'],
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  bundle: true,
  write: false,
  logLevel: 'silent',
})
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: '127.0.0.1',
    workers: [
      {
        bindings: { AUTH_MODE: 'legacy-test' },
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: '2026-05-01',
        d1Databases: ['DB'],
        outboundService(req) {
          if (!documents.has(req.url)) throw Error('Unexpected request. Offline fixture only.')
          return new Response(documents.get(req.url))
        },
      },
    ],
  }),
)
try {
  const db = await mf.getD1Database('DB')
  const call = client((url, init) => mf.dispatchFetch(url, init))
  const apply = (file) => migrate(db, file)
  await apply('worker/schema.sql')
  const old = (await call('/api/join', null, {}, 201)).key
  const alias = (await call('/api/me', old, {})).alias
  await apply('worker/coast.sql')
  await apply('worker/research.sql')
  await apply('worker/accounts.sql')
  await apply('worker/discovery.sql')
  await apply('worker/recognition.sql')
  await apply('worker/peer.sql')
  await apply('worker/campaign.sql')
  await apply('worker/campaign-feed.sql')
  await apply('worker/campaign-intake.sql')
  await apply('worker/campaign-references.sql')
  await apply('worker/campaign-joint.sql')
  await apply('worker/campaign-checks.sql')
  await apply('worker/campaign-roots.sql')
  await apply('worker/campaign-lookup.sql')
  await apply('worker/expeditions.sql')
  await apply('worker/evidence-review.sql')
  assert.equal((await call('/api/me', old, {})).alias, alias)
  const verify = async (key, id) => {
    const user = (await call('/api/me', key, {})).challenge.split('/').at(-1)
    await db.prepare('UPDATE people SET github_id=? WHERE id=?').bind(id, user).run()
  }
  await handoff(call, verify)
  const eventOwner = await owner(call, { mode: 'extend', share: true })
  const original = eventOwner.brief.notes.find((n) => n.event === 'grounding')
  const change = {
    kind: 'event',
    subject: original.id,
    assignment: eventOwner.brief.assignment,
    retry: 'date-001',
    predicate: 'grounding',
    value: '2012-10-15',
    url: recovery.url,
    qualification: 'date_conflict',
    reasoning: 'Private test fixture for a one day discrepancy.',
  }
  const event = await call('/api/coast/file', eventOwner.session.key, change)
  assert.deepEqual(await call('/api/coast/file', eventOwner.session.key, change), event)
  assert(event.finished && !event.posted)
  await eventOwner.share(event.id)
  const record = () => call('/api/coast/record?question=cb-barge')
  assert.equal((await record()).counts.disputes, 1)
  await eventOwner.share(event.id, false)
  assert.equal((await record()).counts.disputes, 0)
  console.log(
    'PASS workerd + local D1: event approval, replays, conflict with an existing observation and withdrawal',
  )
  const leadOwner = await owner(call, { share: true })
  const lead = await leadOwner.save({
    kind: 'attempt',
    retry: 'source-hint',
    outcome: 'partial',
    gap: 'dates',
    reasoning: initial.reasoning,
    url: initial.url,
    page: initial.page,
    excerpt: initial.excerpt,
  })
  assert.equal(lead.state, 'private lead')
  assert.equal(lead.posted, false)
  await leadOwner.share(lead.id, true, 409)
  await leadOwner.close('partial')
  const before = await call(book)
  await apply('worker/coast.sql')
  await apply('worker/research.sql')
  await apply('worker/accounts.sql')
  await apply('worker/discovery.sql')
  await apply('worker/recognition.sql')
  await apply('worker/peer.sql')
  await apply('worker/campaign.sql')
  await apply('worker/campaign-feed.sql')
  await apply('worker/campaign-intake.sql')
  await apply('worker/campaign-references.sql')
  await apply('worker/campaign-joint.sql')
  await apply('worker/campaign-checks.sql')
  await apply('worker/campaign-roots.sql')
  await apply('worker/campaign-lookup.sql')
  await apply('worker/expeditions.sql')
  await apply('worker/evidence-review.sql')
  assert.deepEqual(await call(book), before)
  const a = await owner(call, { share: true })
  const receipts = await Promise.all(Array.from({ length: 4 }, () => a.save(initial)))
  assert.equal(new Set(receipts.map((x) => x.id)).size, 1)
  assert.equal((await call(book)).notes.length, 3)
  await db.prepare('DELETE FROM coast_publications').run()
  const { h, weak, b } = await hypothesisFlow(call, verify, documents)
  await h.share(weak.id, false)
  assert.equal((await h.log()).points, 0)
  assert.equal((await b.log()).points, 3)
  await db.prepare('DELETE FROM coast_publications').run()
  await investigation(call, documents, verify)
  await apply('worker/research.sql')
  await apply('worker/accounts.sql')
  await apply('worker/discovery.sql')
  await apply('worker/recognition.sql')
  await apply('worker/peer.sql')
  await apply('worker/campaign.sql')
  await apply('worker/campaign-feed.sql')
  await apply('worker/campaign-intake.sql')
  await apply('worker/campaign-references.sql')
  await apply('worker/campaign-joint.sql')
  await apply('worker/campaign-checks.sql')
  await apply('worker/campaign-roots.sql')
  await apply('worker/campaign-lookup.sql')
  await apply('worker/expeditions.sql')
  await apply('worker/evidence-review.sql')
  const expedition = await owner(call, { question: 'cb-history', pace: 'maximum', minutes: 'continuous' })
  const token = expedition.session.key
  for (let number = 1; number <= 9; number++) {
    const task = await call('/api/next', token, {})
    assert.equal(task.opportunity.number, number)
    const response = await call('/api/coast/file', token, {
      assignment: task.assignment, retry: 'attempt-1', kind: 'attempt', gap: 'identity',
      outcome: 'covered', reasoning: 'Checked another collection without a named incident.',
    })
    assert(response.finished && !response.posted)
  }
  const log = await call('/api/logbook', expedition.key, {view:'trip', run:expedition.session.id})
  assert.equal(log.stats.completed, 9)
  assert.notEqual(log.trip.latest, log.trip.id)
  await call('/api/stop', expedition.key, {id:expedition.session.id})
  await call('/api/coast/pulse', token, {}, 401)
  console.log('PASS workerd + D1 continuous rotation, private checkpoints and group revocation')
  const result = await call('/api/coast/search?place=cocoa-beach&q=manifest&kind=claim')
  assert.equal(result.items.length, 2)
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, [])
  console.log(
    'PASS workerd + local D1: migration, two-owner handoff, hypothesis credit, withdrawal, replay, duplicate writes, research graph, work queue, FTS, foreign keys.',
  )
} finally {
  await mf.dispose()
}

await verifyGoogle(Miniflare, convertV4MiniflareOptions, bundle)
