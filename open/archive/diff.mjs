import { isDeepStrictEqual } from 'node:util'
import { check } from './files.mjs'
import { inspect } from './verify.mjs'

function changes(before, after, key) {
  const a = new Map(before.map(row => [key(row), row]))
  const b = new Map(after.map(row => [key(row), row]))
  const result = { added: [], changed: [], removed: [] }
  for (const id of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    if (!a.has(id)) result.added.push(id)
    else if (!b.has(id)) result.removed.push(id)
    else if (!isDeepStrictEqual(a.get(id), b.get(id))) result.changed.push(id)
  }
  return result
}

export async function diff(previous, current) {
  const a = await inspect(previous)
  const b = await inspect(current)
  return {
    from: a.manifest.edition,
    to: b.manifest.edition,
    files: changes(a.manifest.files, b.manifest.files, row => row.path),
    collections: changes(a.index.files, b.index.files, row => row.id),
    claims: changes(a.claims, b.claims, row => row.id),
    ...(a.dates || b.dates ? { dates: changes(a.dates ?? [], b.dates ?? [], row => row.id) } : {}),
    sources: changes(a.sources, b.sources, row => row.slug + '/' + row.key),
    notes: changes(a.notes, b.notes, row => row.slug),
    discoveries: changes(a.discoveries, b.discoveries, row => row.slug + '/' + row.mission),
  }
}

if (import.meta.main) {
  check(process.argv.length === 4, 'Usage: node diff.mjs PREVIOUS_DIRECTORY CURRENT_DIRECTORY')
  console.log(JSON.stringify(await diff(process.argv[2], process.argv[3]), null, 2))
}
