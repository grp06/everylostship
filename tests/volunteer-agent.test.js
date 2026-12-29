import assert from 'node:assert/strict'
import test from 'node:test'
import { readingSources } from '../worker/volunteer/agent.js'
import { tasks } from '../worker/volunteer/tasks.js'
import { environment } from './campaign-kit.js'

const slug = 'jennie-wand-1906-74f88f262554'

test('agent leads contain only public links and unanswered editorial questions', () => {
  let total = 0
  for (const ship of new Set(tasks.map((t) => t.slug))) {
    const leads = readingSources(ship)
    for (const lead of leads) {
      assert.deepEqual(Object.keys(lead).sort(), ['question', 'source', 'url'])
      assert.match(lead.question, /\?$/)
      assert.match(lead.url, /^https:\/\/(?:archive\.org|data\.gov\.ie)\//)
      total++
    }
  }
  assert.equal(total, tasks.length)
  assert.equal(readingSources(slug).length, 2)
  assert.equal(readingSources('unknown'), undefined)
})

test('only informed campaign assignments get reading questions without repeat PDF hints', async (t) => {
  const { start, awards } = await environment(t)
  const key = 'gap-' + slug
  const { plan } = await start('reading', { key })
  assert.ok(plan.anchor.archiveHint)
  assert.deepEqual(plan.anchor.readingSources, [{
    source: 'Lloyd’s Register of Shipping',
    question: 'When was Jennie Wand built?',
    url: 'https://archive.org/details/HECROS1906SV/page/n213',
  }])
  const blind = await start('independent', { key, blind: true })
  assert.doesNotMatch(JSON.stringify(blind.plan), /readingSources|HECROS1906SV/)
  assert.deepEqual(awards(), [])
})
