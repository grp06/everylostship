import { check, exact, sha256 } from './files.mjs'

const methods = ['torpedo', 'gunfire', 'mine', 'bomb', 'scuttled']
const slugPattern = /^[a-z0-9][a-z0-9-]{0,119}$/
const text = value => typeof value === 'string' && value.trim().length > 0
function url(value) {
  if (!text(value) || !URL.canParse(value)) return false
  const parsed = new URL(value)
  return parsed.protocol === 'https:' && !parsed.username && !parsed.password
}
const array = value => Array.isArray(value) && value.length > 0
const fields = (row, keys) => exact(row, keys) && keys.every(k => text(row[k]))

export function claimRows(claims) {
  check(Array.isArray(claims), 'Expected an array of claims')
  const ids = new Set(), used = new Set()
  return claims.map((row, i) => {
    const error = 'Invalid claim at row ' + (i + 1)
    check(exact(row, ['id', 'slug', 'field', 'value', 'status', 'sources']), error)
    const { id, slug, field, value, status, sources } = row
    check(text(slug) && slugPattern.test(slug) && field === 'cause' && methods.includes(value) &&
      id === sha256(JSON.stringify([slug, field, value])) && !ids.has(id) &&
      ['checked', 'corroborated', 'disputed'].includes(status) &&
      array(sources) && sources.length <= 2, error)
    ids.add(id)
    for (const [j, key] of sources.entries()) {
      check(['check', 'list'].includes(key) && (!j || sources[j - 1] < key), error)
      const ref = slug + '/' + key
      check(!used.has(ref), error)
      used.add(ref)
    }
    return { id, slug, field, value, status, sources }
  })
}

// The standalone reader can check internal consistency. Only the builder has
// the pinned edition needed to check a conflicting UKHO cause or date.
export function evidence({ claims, sources, notes, discoveries }) {
  const refs = new Map()
  for (const row of sources) {
    check(fields(row, ['slug', 'key', 'url', 'locator', 'family']) && url(row.url) &&
      ['check', 'list'].includes(row.key) && slugPattern.test(row.slug), 'Invalid source')
    if (row.key === 'list')
      check(row.family === 'hmso' && /^https:\/\/www[.]naval-history[.]net\/WW1LossesBrMS(1914-16|1917|1918)[.]htm$/.test(row.url),
        'Invalid loss list reference')
    const ref = row.slug + '/' + row.key
    check(!refs.has(ref), 'Duplicate source')
    refs.set(ref, row)
  }
  const rows = claimRows(claims)
  const groups = Map.groupBy(rows, row => row.slug)
  for (const { slug, sources, status } of rows) {
    const families = new Set()
    for (const key of sources) {
      const ref = slug + '/' + key
      check(refs.has(ref), 'Missing source')
      families.add(refs.get(ref).family)
      refs.delete(ref)
    }
    const expected = families.size > 1 ? 'corroborated' : 'checked'
    check(status === 'disputed' || (groups.get(slug).length === 1 && status === expected),
      'Inconsistent claim status')
  }
  check(!refs.size, 'Unused source')

  const seen = new Set()
  for (const { sources, ...note } of notes) {
    check(fields(note, ['slug', 'name', 'topic', 'date', 'place', 'finding', 'limit', 'question']) &&
      slugPattern.test(note.slug) && !seen.has(note.slug) && array(sources) &&
      sources.every(s => fields(s, ['title', 'locator', 'url']) && url(s.url)), 'Invalid note')
    seen.add(note.slug)
  }
  seen.clear()
  for (const { year, disputed, evidence, followups, ...record } of discoveries) {
    const key = record.slug + '/' + record.mission
    check(fields(record, ['slug', 'name', 'mission', 'credit', 'question', 'answer']) &&
      slugPattern.test(record.slug) && !seen.has(key) && Number.isInteger(year) &&
      (disputed === undefined || (Array.isArray(disputed) && disputed.every(text))) &&
      array(evidence) && evidence.every(e => fields(e, ['title', 'text', 'url', 'locator']) && url(e.url)) &&
      Array.isArray(followups) && followups.every(f => fields(f, ['id', 'question', 'method', 'source']) &&
        url(f.source)), 'Invalid discovery')
    seen.add(key)
  }
}
