import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resolveTarget } from '../worker/donate/resolve.js'
import { instructions } from '../worker/donate/handoff.js'
import { refine } from '../worker/donate/brief.js'
import { shipTarget } from '../worker/donate/ships.js'
import { featured } from '../worker/donate/tasks.js'

const slug = 'heathfield-1910-e840d1e83880'
const history = { localHistory: (path) => JSON.parse(readFileSync('public' + path)) }

test('refining the published launch answer keeps the evidence and follow-up instructions', async () => {
  const { task } = await shipTarget(history, slug, 'lead')
  assert.equal(refine(Object.freeze(task)), task)
  assert.equal(task.id, 'ship/' + slug + '/lead')
  assert.equal(task.question, 'When did Heathfield launch?')
  assert.match(task.context, /19 September 1887/)
  assert.match(task.method, /follow-up/)
  assert.match(task.source, /plimsoll\.southampton\.gov\.uk.*19915\.pdf$/)
})

test('each Heathfield follow-up resolves to its own question and evidence trail', async () => {
  for (const [id, question, method] of [
    ['length', /How long was Heathfield/, /survey|plan/i],
    ['registry', /1875/, /register/i],
    ['yard', /yard number/i, /ledger|construction order/i],
  ]) {
    const target = 'ship/' + slug + '/' + id
    const { task } = await resolveTarget(history, target)
    assert.equal(task.id, target)
    assert.match(task.question, question)
    assert.match(task.source, /^https:\/\//)
    assert.match(task.method, method)
    assert(task.profile.startsWith('/wrecks/' + slug))
  }
  assert.equal(await resolveTarget(history, 'ship/' + slug + '/unknown'), null)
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

test('a guest brief puts follow-up suggestions inside the private summary and preserves the filing format', async () => {
  const url = new URL('https://everylostship.com/research/one')
  const env = { localInstructions: (path) => readFileSync('public' + path, 'utf8') }
  const response = await instructions(new Request(url), env, url, assert.ok)
  const examples = [...(await response.text()).matchAll(/^    (\{.*\})$/gm)].map((m) => JSON.parse(m[1]))
  const lead = examples.find((body) => body.outcome === 'lead')
  const unresolved = examples.find((body) => body.outcome === 'unresolved')
  assert.deepEqual(Object.keys(lead).sort(), ['locator', 'outcome', 'summary', 'url'])
  assert.match(lead.summary, /^Finding: .+ Evidence: .+ Uncertainty: .+ Next question: .+\?$/)
  assert.deepEqual(Object.keys(unresolved).sort(), ['outcome', 'summary'])
  for (const { summary } of [lead, unresolved]) assert.match(summary, /^.{20,700}$/)
})
