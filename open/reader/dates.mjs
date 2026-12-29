import { createHash } from 'node:crypto'

const events = ['sinking.date', 'grounding.date', 'collision.date', 'fire.date', 'abandonment.date']
const exact = (row, keys) => row && typeof row === 'object' && !Array.isArray(row) &&
  Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key))

function validDate(value) {
  if (typeof value !== 'string' || !/^(?:1[5-9]\d\d|20\d\d)-\d\d-\d\d$/.test(value)) return false
  const day = new Date(value)
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value
}

// Keep this module portable in both standalone directories. A family can
// support only one reading of an event, even across conflicting dates.
export function validateDates(dates, dateFamily) {
  const groups = new Map()
  let previous = ''
  for (const [i, row] of dates.entries()) {
    const invalid = () => { throw new Error('Invalid date evidence at row ' + (i + 1)) }
    if (!exact(row, ['id', 'slug', 'field', 'value', 'status', 'sources'])) invalid()
    const { id, slug, field, value, sources } = row
    if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug) ||
        !events.includes(field) || !validDate(value) ||
        id !== createHash('sha256').update(JSON.stringify([slug, field, value])).digest('hex') ||
        id <= previous || !Array.isArray(sources) || !sources.length) invalid()
    previous = id
    const key = slug + '/' + field
    if (!groups.has(key)) groups.set(key, { rows: [], families: new Set() })
    const { rows, families } = groups.get(key)
    rows.push(row)
    let last = ''
    for (const source of sources) {
      if (!exact(source, ['url', 'family'])) invalid()
      const { url, family } = source
      if (typeof url !== 'string' || url <= last || typeof family !== 'string' || !family ||
          dateFamily(url) !== family || families.has(family)) invalid()
      families.add(family)
      last = url
    }
  }
  for (const { rows, families } of groups.values()) {
    const status = rows.length > 1 ? 'disputed' : families.size > 1 ? 'corroborated' : 'checked'
    if (rows.some(row => row.status !== status)) throw new Error('Inconsistent date status')
  }
}

export function catalogYear(year, date) {
  return year || /^(\d{4})(?:-|$)/.exec(date)?.[1]
}
