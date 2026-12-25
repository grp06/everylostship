import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { auditCampaign, verifyCampaign } from '../ops/campaign-audit.mjs'
import { environment, first, journal, second, alternative, paper, quote } from './campaign-kit.js'

test('an independent snapshot replay identifies missing and extra projections and cannot write or identify a reader', async (t) => {
  const { db, start, share, articles, call, review } = await environment(t)
  const one = await start('one'),
    x = await one.file(quote())
  const two = await start('two'),
    y = await two.file(quote(journal, second))
  const duplicate = await start('copy', { share: false }),
    mirror = await duplicate.file(quote())
  const wait = await start('abstain')
  await wait.file({ outcome: 'blocked' })
  const lost = await start('unmatched')
  await lost.file(quote(undefined, alternative))
  const snapshot = () => verifyCampaign(db)
  const initial = snapshot()
  assert.equal(initial.receipts, 3)
  assert.equal(initial.published, 2)
  assert.equal(initial.awards, 2)
  assert.equal(initial.backed, 1)
  assert.equal(initial.countedFields, 8)
  const folder = mkdtempSync(join(tmpdir(), 'research-check-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'consistent.sqlite')
  function clone() {
    db.prepare('VACUUM INTO ?').run(file)
  }
  clone()
  const checkCopy = () =>
    spawnSync(process.execPath, ['--no-warnings', 'ops/campaign-audit.mjs', file], { encoding: 'utf8' })
  const read = checkCopy()
  assert.equal(read.status, 0, read.stderr)
  assert.deepEqual(JSON.parse(read.stdout), { ok: true, totals: initial, broken: {} })
  const copy = new DatabaseSync(file)
  try {
    const was = copy.prepare('SELECT total_changes() AS n').get().n
    const before = readFileSync(file)
    assert.deepEqual(verifyCampaign(copy), initial)
    assert.deepEqual(readFileSync(file), before)
    assert.equal(copy.prepare('SELECT total_changes() AS n').get().n, was)
    articles.set(paper, alternative)
    await call('campaign/check', one.auth, { id: x.id })
    const changed = snapshot()
    assert.equal(changed.held, 2)
    assert.equal(changed.backed, 0)
    assert.equal(changed.awards, 1)
    await share(one.auth, x.id, false)
    await share(duplicate.auth, mirror.id, true)
    assert.equal(snapshot().awards, 1)
    const revision = await review(y.id, 'decline', 0, 'wrong_event')
    assert.equal(snapshot().countedFields, 0)
    assert.equal(snapshot().awards, 0)
    await review(y.id, 'reopen', revision.revision, 'review_error')
    assert.equal(snapshot().awards, 1)
    // Simulate independent failures and a missing vote which also
    // disappeared from the derived view used by ordinary SQL tests.
    copy.exec("UPDATE campaign_fields SET value='forged' WHERE field='grounding.date'")
    const changedFields = auditCampaign(copy)
    assert.ok(changedFields.broken.fields)
    assert.ok(!JSON.stringify(changedFields).includes('forged'))
    copy.exec(
      'DELETE FROM campaign_support; DELETE FROM campaign_fields; DELETE FROM recognition_awards; UPDATE campaign_progress SET backed=0,checked=0',
    )
    const damaged = auditCampaign(copy)
    for (const label of ['fields', 'source independence', 'assignments', 'activity and credit', 'awards'])
      assert.ok(damaged.broken[label], label)
    assert.equal(damaged.ok, false)
    assert.throws(() => verifyCampaign(copy), /replay failed/)
    assert.equal(copy.isTransaction, false)
    copy.exec(
      'INSERT INTO recognition_ledger(person,item,via,rule,delta,version,at,cause) SELECT person,item,via,rule,delta,version,at,cause FROM recognition_ledger LIMIT 1',
    )
    assert.equal(auditCampaign(copy).broken['point balance'], 1)
    // The SQL triggers block changes to immutable history in a normal store.
    // Corruption in a restored file can still affect source bindings.
    copy.exec("UPDATE coast_sources SET record=record || 'tamper'")
    assert.ok(auditCampaign(copy).broken['filing trace'])
  } finally {
    copy.close()
  }
  const result = checkCopy()
  assert.equal(result.status, 1)
  assert.deepEqual(Object.keys(JSON.parse(result.stdout)), ['ok', 'totals', 'broken'])
  for (const value of [x.id, y.id, mirror.id, one.session.id, one.session.key, first, paper, 'forged'])
    assert.ok(!result.stdout.includes(value))
  assert.equal(result.stderr, '')
  const incomplete = spawnSync(
    process.execPath,
    ['--no-warnings', 'ops/campaign-audit.mjs', join(folder, 'absent.sqlite')],
    { encoding: 'utf8' },
  )
  assert.equal(incomplete.status, 2)
  assert.equal(incomplete.stdout, '')
  assert.ok(!incomplete.stderr.includes(folder))
})
test('the operator can detect a stale public reading even when the missing credit was correctly reversed', async (t) => {
  const { db, start, articles, call, share } = await environment(t)
  const a = await start('alice')
  const r = await a.file(quote())
  const b = await start('bob')
  const s = await b.file(quote(journal, second))
  const d = await start('hidden', { share: false })
  await d.file(quote())
  await share(b.auth, s.id, false)
  articles.set(paper, alternative)
  await call('campaign/check', a.auth, { id: r.id })
  assert.equal(verifyCampaign(db).held, 2)
  assert.equal(verifyCampaign(db).awards, 0)
  const savepoint = db.prepare('select count(*) n from recognition_ledger').get().n
  // Alter the derived check only. The ledger remains arithmetically balanced.
  db.exec('UPDATE campaign_checks SET paused=NULL')
  const fault = auditCampaign(db)
  assert.equal(fault.ok, false)
  assert.ok(fault.broken['publisher checks'])
  assert.ok(fault.broken['citation visibility'])
  assert.equal(db.prepare('select count(*) n from recognition_ledger').get().n, savepoint)
  db.exec("UPDATE campaign_checks SET paused='changed'")
  assert.ok(auditCampaign(db).ok)
})
