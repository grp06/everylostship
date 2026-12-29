import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { renderReceipt } from '../worker/donate/receipt.js'

test('guest counts preserve missing steps and UTC grant dates without joining people or tasks', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE people(id TEXT PRIMARY KEY)')
  for (const path of ['worker/welcome.sql', 'worker/donate/schema.sql'])
    db.exec(readFileSync(path, 'utf8'))
  const report = db.prepare(readFileSync('worker/donate/report.sql', 'utf8'))
  assert.deepEqual(report.all(), [])
  db.exec(`
    INSERT INTO welcome_totals VALUES
      (date('now','-30 days'),'landing',99),
      (date('now','-29 days'),'landing',3),
      (date('now','-1 day'),'landing',10),
      (date('now','-1 day'),'prompt_created',20);
    INSERT INTO donation_events VALUES
      (date('now','-1 day'),'landing',9),
      (date('now','-1 day'),'copy',6),
      (date('now','-1 day'),'handoff',4),
      (date('now'),'receipt',1),
      (date('now'),'share',1);
    INSERT INTO people VALUES ('private-owner');
  `)
  const midnight = db.prepare("SELECT unixepoch('now','start of day')*1000 AS time").get().time
  const insert = db.prepare(`INSERT INTO donation_runs
    (id,proof,task,started,expires,submitted,outcome,reviewed,owner)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const targeted = JSON.stringify({ id: 'place/gn-4151441', name: 'Cocoa Beach' })
  function run(id, task, outcome, reviewed, owner = null, start = midnight - 1000) {
    insert.run(id, 'secret-' + id, task, start, start + 900000, outcome ? start + 2000 : null, outcome, reviewed, owner)
  }
  run('1', targeted, 'lead', 'retain', 'private-owner')
  run('2', 'deck', 'unresolved', null)
  run('3', targeted, null, null)
  run('4', 'deck', 'lead', 'dismiss')
  run('5', 'deck', null, null, null, midnight - 2 * 86400000)
  run('6', 'deck', null, null, null, midnight - 30 * 86400000)

  const days = report.all()
  assert.equal(days.length, 4)
  const [today, yesterday, grantsOnly, homeOnly] = days
  assert.equal(today.views, 1)
  assert.equal(today.shares, 1)
  assert.equal(today.filed, 0)
  assert.equal(grantsOnly.starts, 1)
  assert.equal(grantsOnly.copies, 0)
  assert.equal(homeOnly.home_views, 3)
  assert.equal(homeOnly.starts, 0)
  assert.deepEqual({ ...yesterday }, {
    day: new Date(midnight - 1000).toISOString().slice(0, 10),
    home_views: 10, landings: 9, copies: 6, handoffs: 4,
    starts: 4, targeted_starts: 2, filed: 3, targeted_filed: 1,
    leads: 2, unresolved: 1, pending: 1, retained: 1, dismissed: 1,
    views: 0, shares: 0, claimed: 1,
  })
})

test('anonymous receipts return to the public subject and show no private fields', () => {
  for (const [profile, label, year] of [
    ['/atlas.html?place=gn-4151441&radiusKm=25', 'Explore the map', ''],
    ['/investigations/titanic#ship-rms-titanic', 'Read the story', '14 April – June 1912'],
    ['/wrecks/rms-titanic-1912#research', 'View the ship record', 1912],
  ]) {
    const task = { name: 'A & B', year, profile, question: 'Which account mentions <B>?', source: 'private-source' }
    const html = renderReceipt(
      { id: 'a'.repeat(32), day: '2026-12-28', task, outcome: 'lead', summary: 'private-summary' },
      'https://everylostship.com',
    )
    assert(html.includes('A &amp; B'))
    assert(html.includes('Which account mentions &lt;B&gt;?'))
    assert(html.includes('href="' + profile.replaceAll('&', '&amp;') + '">' + label))
    assert(!html.includes('private-source') && !html.includes('private-summary'))
    assert(!html.includes('undefined') && !html.includes('()'))
    assert.equal(html.includes('<span>' + year + '</span>'), !!year)
  }
})
