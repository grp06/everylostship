import test from 'node:test'
import assert from 'node:assert/strict'
import { comparePhoto, checkPassage, summarize } from '../research/campaign/reserve-score.mjs'
import reserve from '../research/campaign/reserve-checks.json' with { type: 'json' }

test('masked rows require the full normalized name, a single day and the printed stage together', () => {
  const row = { section: 'Burnt', name: 'Thérèse-Marie', day: '06-22' }
  const check = { vessel: 'Therese Marie', section: 'Burnt', month: 6, day: 22, plain: true }
  assert(comparePhoto(check, row).complete)
  for (const patch of [
    { vessel: 'Therese' },
    { plain: false },
    { plain: 'true' },
    { month: '06' },
    { day: 23 },
    { section: 'Foundered' },
  ]) {
    assert.equal(comparePhoto({ ...check, ...patch }, row).complete, false)
  }
})
test('the suggested date or a different event on the same day cannot confirm a printed heading', () => {
  const brief = { vessel: 'Eastland', year: 1915 }
  const row = { section: 'Collision', year: 1915, day: '07-24' }
  const statement = 'The steamship Eastland sank on July 24, 1915.'
  const event = { date: '1915-07-24', event: 'collision', sourceWords: statement }
  const p = checkPassage(brief, row, [statement], event)
  assert.equal(p.typedDay, event.date)
  assert.equal(p.event, 'sinking')
  assert.equal(p.aligned, false)
  assert.equal(p.proposedStage, true)
  assert.equal(checkPassage(brief, { ...row, section: 'Foundered' }, [statement], event).aligned, true)
  const absent = checkPassage(brief, row, [statement + ' Outside the excerpt.'], {
    ...event,
    sourceWords: statement.replace('sank', 'collided'),
    date: '1915-02-29',
  })
  assert.equal(absent.matched, false)
  assert.equal(absent.event, null)
  assert.equal(absent.valid, false)
})
test('preserve the full annual-return comparison including all absences and the qualified cells', () => {
  const report = summarize(reserve)
  assert.equal(report.sensors.complete, 72)
  assert.equal(report.web.none + report.web.unclear + report.web.visited, 76)
  assert.equal(report.web.exactTypedPair, 0)
  assert.equal(report.web.advanced, 203)
  const changed = structuredClone(reserve)
  changed[0].cache += 1
  assert.throws(() => summarize(changed), /frozen readings/)
})
