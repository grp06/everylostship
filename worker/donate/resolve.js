import { folioTarget } from './folio.js'
import { assignment, privateIds } from '../impact/questions.js'
import { resolution } from '../discovery/state.js'
import { featured, tasks } from './tasks.js'
import { areaTarget } from './areas.js'
import { storyTarget } from './story.js'
import { refine } from './brief.js'
import { previewCheck } from './independent.js'
import { shipTarget } from './ships.js'

const deck = new Map(tasks.map((t) => [t.id, t]))
// Keep old receipts readable. The launch notice also names Heathfield’s shipyard.
const retired = new Set(['slieve-bloom-1918-824428387512', 'zetland-1898-2e12a0fcd74d', 'heathfield-1910-e840d1e83880'])
const individual = featured.filter(t => !retired.has(t.id) && !resolution(t.id))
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
  if (kind === 'folio') return folioTarget(slug, choice)
  if (kind === 'verify') return previewCheck(env, id)
  let result
  if (kind === 'ship') result = await shipTarget(env, slug, choice)
  else if (kind === 'story') result = storyTarget(slug, choice)
  else if (!choice && (kind === 'place' || kind === 'question'))
    result = await areaTarget(env, kind, slug)
  return result?.task.id === id ? { ...result, task: refine(result.task) } : null
}
