import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { notes } from '../../worker/discovery/field-notes.js'
import { records } from '../../worker/discovery/records.js'
import { ships } from '../../worker/impact/questions.js'
import { ids } from './catalog.mjs'
import { claimRows } from './evidence.mjs'
import { check, exact, json, output, read, sha256 } from './files.mjs'
import { inspect } from './verify.mjs'

// The public feed has no date. Check the method against the same edition
// fingerprint as worker/impact/filing.js, including losses with differing dates.
function listDate(ship, value) {
  const { url, version } = ship.sources.list
  const matches = day => sha256([ship.slug, url, day, value].join('|')).slice(0, 32) === version
  if (matches(ship.day)) return ship.day
  const date = new Date(Date.UTC(ship.year, 0, 1))
  while (date.getUTCFullYear() === ship.year) {
    const day = date.toISOString().slice(0, 10)
    if (matches(day)) return day
    date.setUTCDate(date.getUTCDate() + 1)
  }
  throw new Error('Method does not match the active list edition')
}

export function projectFeed(feed) {
  check(exact(feed, ['schema', 'claims']) && feed.schema === 1 && Array.isArray(feed.claims) &&
    feed.claims.length <= ships.size * 2, 'Invalid public feed')
  const claims = claimRows(feed.claims).sort((a, b) => a.id < b.id ? -1 : 1)
  const sources = []
  for (const [slug, rows] of Map.groupBy(claims, row => row.slug)) {
    const ship = ships.get(slug)
    check(ship, 'Claim outside the active edition')
    let conflict = rows.length > 1
    const families = new Set()
    for (const { value, sources: keys } of rows) {
      if (ship.known && ship.known !== value) conflict = true
      for (const key of keys) {
        const doc = ship.sources[key]
        check(doc && doc.version, 'No active source for claim')
        let locator = doc.locator
        if (key === 'list') {
          const day = listDate(ship, value)
          if (day !== ship.day) conflict = true
          locator = day.slice(0, 7) + ' · ' + ship.name + ' · ' + ship.tons + ' gross tons'
        } else check(doc.method === value, 'Method does not match the active account')
        families.add(doc.family)
        sources.push({ slug, key, url: doc.url, locator, family: doc.family })
      }
    }
    const expected = conflict ? 'disputed' : families.size > 1 ? 'corroborated' : 'checked'
    check(rows.every(row => row.status === expected), 'Status does not match consented sources and edition')
  }
  sources.sort((a, b) => a.slug === b.slug ? (a.key < b.key ? -1 : 1) : (a.slug < b.slug ? -1 : 1))
  return { claims, sources }
}

export async function build(out, feed) {
  const { claims, sources } = projectFeed(feed === undefined ? { schema: 1, claims: [] } : feed)
  return output(out, async stage => {
    mkdirSync(join(stage, 'catalog'))
    for (const name of ['index.json', 'README.txt', ...ids.map(id => id + '.csv.gz')]) {
      const bytes = read(new URL('../../public/data/' + name, import.meta.url))
      writeFileSync(join(stage, 'catalog', name), bytes)
    }
    for (const [name, rows] of Object.entries({ claims, sources, notes, discoveries: records })) {
      writeFileSync(join(stage, name + '.jsonl'), rows.map(row => JSON.stringify(row) + '\n').join(''))
    }
    const { manifest } = await inspect(stage, { building: true })
    writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    return manifest
  })
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const usage = 'Usage: node build.mjs --out DIRECTORY [--feed PATH]'
  const options = new Map()
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i], value = args[i + 1]
    check(['--out', '--feed'].includes(key) && !options.has(key) && value && !value.startsWith('--'), usage)
    options.set(key, value)
  }
  check(options.has('--out'), usage)
  const feed = options.has('--feed') ? json(read(options.get('--feed'), 1024 * 1024), 'public feed') : undefined
  const manifest = await build(options.get('--out'), feed)
  console.log('Built', manifest.files.length, 'files for', manifest.edition)
}
