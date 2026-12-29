import hints from '../campaign-returns.json' with { type: 'json' }
import rows from './returns.json' with { type: 'json' }
import registers from './registers.json' with { type: 'json' }
import accounts from './ireland.json' with { type: 'json' }
export { isAnswer } from '../../public/volunteer/fields.js'

// Identifiers name a versioned editorial question, not a catalog correction.
// Never change the target field or underlying evidence of an existing ID.
// The last field is omitted from assignments even for a requested task ID.
export const catalogDates = new Map(rows.map((row) => ['day-' + row[0], row[5]]))
// This queue is derived only from the original scan trial. The task sent
// to the browser stays identical across queues and contains no predictions.
export const checks = new Set()
for (const [slug, , year, page, row, date] of rows) {
  const prior = hints['gap-' + slug]
  if (!prior || prior[1] !== year || prior[2] !== page || prior[4] !== row) continue
  if (!prior[6] || (date.length === 10 && prior[6] !== date.slice(5))) checks.add('day-' + slug)
}
const collection = [
  ...registers,
  ...accounts.map(({ slug, vessel, year, row, excerpt }) => ({
    id: 'event-' + slug,
    slug,
    vessel,
    year,
    row,
    excerpt,
    source: 'ireland',
    kind: 'event',
  })),
  ...rows.map(([slug, vessel, year, page, row]) => ({
    id: 'day-' + slug,
    slug,
    vessel,
    year,
    page,
    row,
    source: 'returns',
    kind: 'day',
  })),
]

// Mix the source collections so the daily record and a sequence of skips
// don't walk through an entire volume in order. The first scan stays local.
export const tasks = [
  collection[0],
  ...collection.slice(1).sort((a, b) => {
    const left = a.slug.slice(-12),
      right = b.slug.slice(-12)
    return left < right ? -1 : left > right ? 1 : 0
  }),
]
