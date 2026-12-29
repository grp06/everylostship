import { tasks } from './tasks.js'
import { readingSource, questionParts } from '../../public/volunteer/fields.js'

// Index the original editorial questions only. Some ships have both a
// casualty return and a register entry. Neither is an independent verdict.
const byShip = new Map()
for (const task of tasks) {
  if (!byShip.has(task.slug)) byShip.set(task.slug, [])
  byShip.get(task.slug).push(task)
}

export function readingSources(slug) {
  return byShip.get(slug)?.map((task) => {
    const [start, end] = questionParts[task.kind]
    return { ...readingSource(task), question: start + task.vessel + end }
  })
}
