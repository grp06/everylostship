import { collection } from '../../research/investigations/collection.js'

export const shipAnchor = (ship) =>
  'ship-' +
  ship.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-$/, '')

export const storyId = (story, index) => 'story/' + story.id + '/' + index

// A named vessel may be missing from the catalog or appear there under a
// different research question. Keep the assignment tied to the story itself.
export function storyTarget(id, index) {
  if (typeof index !== 'string' || !/^(0|[1-9]\d?)$/.test(index)) return null
  const story = collection.find((s) => s.id === id)
  const ship = story?.ships[index]
  if (!ship) return null
  const source = story.sources.find((s) => s.id === ship.refs[0])
  return {
    task: {
      id: storyId(story, index),
      name: ship.name,
      year: story.date,
      question: ship.question,
      method:
        'Read the cited account and look for an independent record. Check the vessel’s identity and distinguish the event date from the publication date. Cite the passage or page and note any disagreement.',
      source: source.url,
      context: story.topic + ' · ' + ship.story,
      profile: '/investigations/' + id + '#' + shipAnchor(ship),
    },
    extended: null,
  }
}
