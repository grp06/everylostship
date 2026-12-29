import { tasks } from './tasks.js'
import { areaTarget } from './areas.js'
import { storyTarget } from './story.js'
import { refine } from './brief.js'
import { shipTarget } from './ships.js'

const deck = new Map(tasks.map((t) => [t.id, t]))
export const deckIds = JSON.stringify([...deck.keys()])

// Legacy assignments reference a fixed deck. A targeted assignment freezes the
// public question as issued, so later edits cannot change a receipt or review.
export function assigned(value) {
  return value.startsWith('{') ? JSON.parse(value) : deck.get(value)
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
