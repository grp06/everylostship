import { isDeepStrictEqual } from 'node:util'
import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { check, exact, json, read, sha256 } from './files.mjs'
import { ids, scan } from './catalog.mjs'
import { evidence } from './evidence.mjs'
import { dateFamily } from './date-source.mjs'
import { catalogYear, validateDates } from './dates.mjs'

const paths = ['index.json', 'README.txt', ...ids.map(id => id + '.csv.gz')]

function directory(path, names) {
  check(lstatSync(path).isDirectory() && isDeepStrictEqual(readdirSync(path).sort(), names.toSorted()),
    'Unexpected or missing archive entries')
}

function lines(bytes, label) {
  if (!bytes.length) return []
  const rows = new TextDecoder('utf-8', { fatal: true }).decode(bytes).split('\n')
  check(rows.pop() === '', 'Missing newline in ' + label)
  return rows.map((row, i) => json(row, label + ' row ' + (i + 1)))
}

export async function inspect(root, { building = false, visit } = {}) {
  const collections = ['claims', 'sources', 'notes', 'discoveries']
  if (readdirSync(root).includes('dates.jsonl')) collections.push('dates')
  const names = ['catalog', ...collections.map(name => name + '.jsonl')]
  if (!building) names.push('manifest.json')
  directory(root, names)
  directory(join(root, 'catalog'), paths)
  const files = [], data = {}
  function load(path) {
    const bytes = read(join(root, path))
    const entry = { path, sha256: sha256(bytes), bytes: bytes.length }
    files.push(entry)
    return { bytes, entry }
  }
  for (const name of collections) {
    const { bytes, entry } = load(name + '.jsonl')
    data[name] = lines(bytes, name)
    entry.rows = data[name].length
  }
  evidence(data)
  const dates = data.dates ?? []
  validateDates(dates, dateFamily)
  const missingDates = new Set(dates.map(d => d.slug + '/' + d.value.slice(0, 4)))
  const missing = new Set(data.claims.map(c => c.slug))
  const index = json(load('catalog/index.json').bytes, 'catalog index')
  check(exact(index, ['version', 'edition', 'files']) && index.version === 1 &&
    typeof index.edition === 'string' && index.edition && Array.isArray(index.files) &&
    isDeepStrictEqual(index.files.map(item => item.id).sort(), ids), 'Invalid catalog index')
  const readme = new TextDecoder('utf-8', { fatal: true }).decode(load('catalog/README.txt').bytes)
  for (const item of index.files) {
    const file = item.id + '.csv.gz'
    check(exact(item, ['id', 'name', 'source', 'attribution', 'license', 'licenseUrl', 'notes',
      'edition', 'total', 'rows', 'bytes', 'sha256', 'url']) &&
      item.url === '/data/' + file && Number.isSafeInteger(item.rows) && item.rows >= 0 &&
      item.rows <= 1000000 && Number.isSafeInteger(item.total) && item.total >= item.rows &&
      ['edition', 'name', 'source', 'attribution', 'license', 'licenseUrl', 'notes'].every(k =>
        typeof item[k] === 'string' && item[k] && (k === 'edition' || readme.includes(item[k]))),
    'Invalid catalog metadata for ' + file)
    const { bytes, entry } = load('catalog/' + file)
    check(entry.sha256 === item.sha256 && entry.bytes === item.bytes, 'Catalog checksum mismatch for ' + file)
    entry.rows = await scan(bytes, item, (id, number, row) => {
      missing.delete(row[0])
      if (missingDates.size) missingDates.delete(row[0] + '/' + catalogYear(row[2], row[3]))
      visit?.(id, number, row)
    })
  }
  check(!missing.size, 'Claim outside the catalog')
  check(!missingDates.size, 'Date outside the catalog or wrong year')
  files.sort((a, b) => a.path < b.path ? -1 : 1)
  const manifest = { schema: 1, edition: index.edition, files }
  if (!building) {
    const saved = json(read(join(root, 'manifest.json')), 'manifest')
    check(isDeepStrictEqual(saved, manifest), 'Manifest mismatch')
  }
  return { manifest, index, readme, ...data }
}

if (import.meta.main) {
  check(process.argv.length === 3, 'Usage: node verify.mjs DIRECTORY')
  const { manifest } = await inspect(process.argv[2])
  console.log('Verified', manifest.files.length, 'files for', manifest.edition)
}
