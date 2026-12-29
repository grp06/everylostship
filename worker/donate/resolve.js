import { assignment, privateIds } from '../impact/questions.js'
import { featured, tasks } from './tasks.js'
import { areaTarget } from './areas.js'
import { storyTarget } from './story.js'
import { refine } from './brief.js'
import { shipTarget } from './ships.js'

const deck = new Map(tasks.map((t) => [t.id, t]))
// Keep past scan receipts readable, but send new agents to source research.
const retired = new Set(['slieve-bloom-1918-824428387512', 'zetland-1898-2e12a0fcd74d'])
const individual = featured.filter(t => !retired.has(t.id))
export const deckIds = JSON.stringify([...individual.map(t => t.id), ...privateIds])

// Legacy assignments reference a fixed deck. A targeted assignment freezes the
// public question as issued, so later edits cannot change a receipt or review.
export function assigned(value) {
  return value.startsWith('{') ? JSON.parse(value) : deck.get(value) || assignment(value)
}

// Never accept user-provided questions, links, coordinates or instructions.
export async function resolveTarget(env, id) {
  if (typeof id !== 'string' || id.length > 160 ||
      !/^[a-z]+\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(id)) return null
  const [kind, slug, choice] = id.split('/')
  let result
  if (kind === 'ship') result = await shipTarget(env, slug, choice)
  else if (kind === 'story') result = storyTarget(slug, choice)
  else if (!choice && (kind === 'place' || kind === 'question'))
    result = await areaTarget(env, kind, slug)
  return result?.task.id === id ? { ...result, task: refine(result.task) } : null
}
