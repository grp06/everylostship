import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { refine } from '../worker/donate/brief.js'
import { shipTarget } from '../worker/donate/ships.js'
import { featured } from '../worker/donate/tasks.js'

const slug = 'heathfield-1910-e840d1e83880'
const history = { localHistory: (path) => JSON.parse(readFileSync('public' + path)) }

test('Heathfield asks for independent evidence of the day without seeding the proposed date', async () => {
  const { task } = await shipTarget(history, slug, 'lead')
  const brief = refine(Object.freeze(task))
  assert.equal(brief.id, task.id)
  assert.equal(brief.profile, task.profile)
  assert.match(brief.question, /launch date.*2,140-gross-ton Heathfield/)
  assert.match(brief.source, /plimsoll\.southampton\.gov\.uk.*19915\.pdf$/)
  assert.match(brief.context, /7403.*94332.*1887.*no launch day/)
  assert.match(brief.method, /Northern Echo.*5482/)
  assert.match(brief.method, /unresolved/)
  assert.doesNotMatch(JSON.stringify(brief), /19(?:th)? September 1887/)
})

test('the general deck keeps its separate builder question, other missions stay unchanged', async () => {
  const original = featured.find((task) => task.id === slug)
  const brief = refine(original)
  assert.equal(brief.question, original.question)
  assert.match(brief.method, /builder/)
  assert.doesNotMatch(brief.context, /Withy/)
  const { task } = await shipTarget(history, slug, 'incident')
  assert.equal(refine(task), task)
  for (const other of featured) if (other !== original) assert.equal(refine(other), other)
})
