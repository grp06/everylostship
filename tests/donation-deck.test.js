import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { assigned, deckIds } from '../worker/donate/resolve.js'
import { featured as tasks, tasks as allTasks } from '../worker/donate/tasks.js'

test('guest deck asks one distinct question for each of the 13 original archive leads', () => {
  const leads = JSON.parse(readFileSync('research/histories/leads.json', 'utf8'))
  assert.equal(tasks.length, 13)
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length)
  assert.equal(new Set(tasks.map((t) => t.question)).size, tasks.length)
  assert.deepEqual(tasks.map((t) => t.slug).sort(), Object.keys(leads).sort())
  for (const { id, slug, question, context, method, source } of tasks) {
    assert.match(id, /^[a-z0-9-]{1,80}$/)
    assert.match(question, /^[^?]+\?$/)
    assert.notEqual(question, leads[slug].question)
    assert.ok(method.length > 0)
    assert.ok(context.includes(leads[slug].text))
    assert.ok(context.includes(leads[slug].label))
    assert.equal(source, leads[slug].url)
    const url = new URL(source)
    assert.equal(url.protocol, 'https:')
    assert.equal(url.username + url.password, '')
  }
})

test('every guest research question leads back to the correct published ship and date', () => {
  for (const { slug, name, profile, year, source } of tasks) {
    const row = JSON.parse(readFileSync('public/histories/data/' + slug.slice(-2) + '.json', 'utf8'))[slug]
    assert.equal(row.name.toUpperCase(), name.toUpperCase())
    assert.equal(Number(row.date.slice(0, 4)), year)
    assert.equal(row.lead.url, source)
    assert.equal(profile, '/wrecks/' + slug + '#history')
  }
})

test('guest scan assignments use the pinned pages without taking reading room tasks', () => {
  const read = (path) => JSON.parse(readFileSync(path))
  const reserved = new Set(read('worker/volunteer/returns.json').map((r) => r[0]))
  for (const file of ['registers', 'ireland'])
    for (const row of read('worker/volunteer/' + file + '.json')) reserved.add(row.slug)
  assert.equal(new Set(allTasks.map((t) => t.id)).size, allTasks.length)
  const shards = new Map()
  for (const task of allTasks.slice(tasks.length)) {
    assert(!reserved.has(task.slug))
    const suffix = task.slug.slice(-2)
    if (!shards.has(suffix)) shards.set(suffix, read('public/histories/data/' + suffix + '.json'))
    const entry = shards.get(suffix)[task.slug]
    assert.equal(task.name, entry.name)
    assert(task.question.includes(entry.facts.tonnage + ' tons'))
    assert.equal(
      task.source,
      'https://archive.org/download/HECCR1890/' + entry.scan.year + '.pdf#page=' + entry.scan.page,
    )
  }
})

test('resolved rescue and shipyard questions stay out of new random assignments', () => {
  const ids = JSON.parse(deckIds)
  for (const slug of ['thistlemor-1909-9d812442a747', 'heathfield-1910-e840d1e83880']) {
    assert(!ids.includes(slug))
    assert.equal(assigned(slug).slug, slug)
  }
})
