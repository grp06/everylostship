import { readFileSync, writeFileSync } from 'node:fs'
import { missions } from '../../worker/histories/tasks.js'
import assert from 'node:assert/strict'

const root = 'public/histories/'
const index = [], questions = new Set(), counts = {}
for (let i = 0; i < 256; i++) {
  const suffix = i.toString(16).padStart(2, '0')
  const shard = JSON.parse(readFileSync(root + 'data/' + suffix + '.json'))
  for (const [slug, profile] of Object.entries(shard)) {
    assert(slug.endsWith(suffix))
    const { name, date, region, lead } = profile
    const tasks = missions(profile, slug)
    for (const { id, question } of tasks) {
      assert(!questions.has(question), question)
      questions.add(question)
      counts[id] = (counts[id] || 0) + 1
    }
    index.push([slug, name, date, region, tasks.map(t => t.id), lead?.question || null])
  }
}
index.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
console.log(index.length, 'profiles,', questions.size, 'tasks', counts)
writeFileSync(root + 'index.json', JSON.stringify(index) + '\n')
