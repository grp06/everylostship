// Score a privately journaled pair without copying historic text or personal research.
import assert from 'node:assert/strict'
import { readFileSync, realpathSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { createHash } from 'node:crypto'
const ids = JSON.parse(readFileSync(new URL('paired-registers.json', import.meta.url)))
const journal = process.argv[2]
assert.equal(ids.length, 12)
assert.ok(
  journal && relative(realpathSync('.'), realpathSync(journal)).startsWith('..' + sep),
  'Use a private log outside this project',
)
const read = (file) => readFileSync(join(journal, file), 'utf8')
const lines = (file) =>
  read(file)
    .trim()
    .split(/\n/)
    .map((s) => JSON.parse(s))
const events = lines('voyages.jsonl')
const calls = lines('requests.jsonl')
let work
for (const wave of ['Q', 'V']) {
  const t = { checks: 0, searches: 0, extracts: 0, opened: 0, backed: 0, cited: 0, outcomes: {} }
  for (const [i, key] of ids.entries()) {
    const run = 'field-' + wave + '-directional-' + i
    const records = events.filter((v) => v.run === run)
    const sent = records.filter((v) => v.stage === 'assigned')
    const done = records.filter((v) => v.stage === 'done')
    assert.equal(sent.length, 1)
    assert.equal(done.length, 1)
    assert.equal(sent[0].blind, wave === 'V')
    assert.equal(sent[0].key, key)
    const result = done[0]
    const filed = JSON.parse(read(run + '.receipt'))
    assert.equal(filed.response.status, result.outcome)
    const questions = calls.filter(
      (v) => v.run === run && v.method === 'search' && v.status === 200 && !v.cache,
    )
    assert.ok(questions.length >= 1 && questions.length <= 3 && questions.every((v) => v.mode === 'advanced'))
    t.searches += questions.length
    const opens = calls.filter((v) => v.run === run && v.method === 'extract')
    t.extracts += opens.length
    assert.ok(opens.length <= 2)
    if (opens.some((v) => v.cache || (v.status === 200 && v.n))) t.opened++
    assert.equal(result.afterWithdraw, result.visible ? 2 : 0)
    if (filed.body.url) {
      assert.ok(filed.opened && result.visible)
      assert.equal(i, 0)
      assert.ok(!result.counted)
      assert.equal(result.points, 0)
      const item = records.find((v) => v.tool === 'provider retrieval')
      assert.ok(item?.digest && existsSync(join(journal, item.digest + '.read')))
      assert.equal(
        createHash('sha256')
          .update(read(item.digest + '.read'))
          .digest('hex'),
        item.digest,
      )
      const doc = new URL(filed.body.url)
      assert.equal(doc.host, 'www.courtlistener.com')
      const series = doc.origin + doc.pathname
      work ||= series
      assert.equal(series, work)
      t.cited++
    }
    t.outcomes[result.outcome] = (t.outcomes[result.outcome] || 0) + 1
    if (result.counted) t.backed++
    t.checks++
  }
  console.log(wave === 'V' ? 'name and year' : 'assisted', t)
}
