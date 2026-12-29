import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'
import { dateFamily } from './date-source.mjs'
import { catalogYear, validateDates } from './dates.mjs'

const ids = ['fr', 'ie', 'ns', 'sa', 'ukho', 'wa', 'wiki']
const header = 'slug,name,year,date,region,type,flag,cause,status,source,source_url,list_url,attribution,license,license_url'
const digest = /^[a-f0-9]{64}$/
const slugPattern = /^[a-z0-9-]+$/
const sourceKeys = ['check', 'list']
const values = ['torpedo', 'gunfire', 'mine', 'bomb', 'scuttled']
export const statuses = ['checked', 'corroborated', 'disputed']
const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
const nonempty = (s) => typeof s === 'string' && s.trim().length > 0
const validSlug = (s) => nonempty(s) && slugPattern.test(s)
const count = (n) => Number.isSafeInteger(n) && n >= 0

function check(ok, label) {
  if (!ok) throw new Error('Invalid ' + label)
}

function verify(bytes, entry) {
  check(bytes.length === entry.bytes && createHash('sha256').update(bytes).digest('hex') === entry.sha256,
    'size or SHA-256 for ' + (entry.path || entry.id))
}

// JSON.parse silently keeps only the last occurrence of a duplicate key.
function json(text) {
  let members = 0, value
  try {
    value = JSON.parse(text, (_, item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) members += Object.keys(item).length
      return item
    })
  } catch {
    throw new Error('Invalid snapshot JSON')
  }
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"|:/g)) if (token[0] === ':') members--
  check(!members, 'duplicate JSON key')
  return value
}

// Walk real files only. Manifest strings are never used to open arbitrary paths.
function snapshot(root) {
  const files = new Map()
  let total = 0
  function walk(dir) {
    for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = dir + item.name
      check(/^[a-zA-Z0-9_.-]+$/.test(item.name) && files.size < 1024 && path.length < 512, 'archive path')
      if (item.isDirectory()) walk(path + '/')
      else {
        check(item.isFile(), 'archive file type')
        const size = lstatSync(join(root, path)).size
        total += size
        check(total <= 128 * 1024 * 1024, 'archive size')
        files.set(path, size)
      }
    }
  }
  check(lstatSync(root).isDirectory(), 'snapshot directory')
  walk('')
  check(files.delete('manifest.json'), 'snapshot: missing manifest.json')
  const manifest = json(utf8(readFileSync(join(root, 'manifest.json'))))
  check(fields(manifest, ['schema', 'files'], ['edition']) && manifest.schema === 1 &&
    Array.isArray(manifest.files) && manifest.files.length === files.size,
    'schema or file count')
  const entries = new Map()
  let previous = ''
  for (const entry of manifest.files) {
    const { path, bytes, sha256, rows } = entry
    check(fields(entry, ['path', 'bytes', 'sha256'], ['rows']) &&
      typeof path === 'string' && path > previous && files.has(path) && files.get(path) === bytes &&
      digest.test(sha256) && (rows === undefined || count(rows)), 'manifest entry')
    previous = path
    const data = readFileSync(join(root, path))
    verify(data, entry)
    entries.set(path, { data, rows })
  }
  return (path, optional = false) => {
    check(optional || entries.has(path), 'snapshot: missing ' + path)
    return entries.get(path)
  }
}

function jsonLines(get, name) {
  const entry = get(name + '.jsonl', name === 'dates')
  if (!entry) return []
  const { data, rows } = entry
  if (name === 'dates') check(count(rows) && (!data.length || data.at(-1) === 10), 'dates file')
  const lines = utf8(data).split(/\r?\n/)
  if (lines.at(-1) === '') lines.pop()
  check(rows === undefined || rows === lines.length, name + ' row count')
  return lines.map(json)
}

function url(s) {
  if (!nonempty(s) || !URL.canParse(s)) return false
  const u = new URL(s)
  return u.protocol === 'https:' && !u.username && !u.password
}

function fields(obj, keys, optional = []) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) &&
    keys.every((k) => Object.hasOwn(obj, k)) &&
    Object.keys(obj).every((k) => keys.includes(k) || optional.includes(k))
}

function prose(obj, keys, extra = [], optional = []) {
  return fields(obj, [...keys, ...extra], optional) && keys.every((k) => nonempty(obj[k]))
}

function editorial(notes, discoveries, bySlug) {
  const noteIndex = new Map(), answers = new Map()
  for (const n of notes) {
    check(prose(n, ['slug', 'name', 'place', 'topic', 'date', 'finding', 'limit', 'question'], ['sources']) &&
      validSlug(n.slug) && !noteIndex.has(n.slug) && Array.isArray(n.sources) && n.sources.length > 0 &&
      n.sources.every((s) => prose(s, ['title', 'locator', 'url']) && url(s.url)), 'field note')
    noteIndex.set(n.slug, n)
  }
  for (const d of discoveries) {
    check(prose(d, ['slug', 'name', 'mission', 'credit', 'question', 'answer'],
      ['year', 'evidence', 'followups'], ['disputed']) &&
      bySlug.has(d.slug) && !answers.has(d.slug) && count(d.year) &&
      (d.disputed === undefined || (Array.isArray(d.disputed) && d.disputed.every(nonempty))) &&
      Array.isArray(d.evidence) && d.evidence.length > 0 &&
      d.evidence.every((s) => prose(s, ['title', 'text', 'url', 'locator']) && url(s.url)) &&
      Array.isArray(d.followups) && d.followups.every((f) =>
        prose(f, ['id', 'question', 'method', 'source']) && validSlug(f.id) && url(f.source)), 'discovery')
    answers.set(d.slug, d)
  }
  return { noteIndex, answers }
}

function evidence(claims, sources, dates, bySlug) {
  const references = new Map(), byId = new Map(), byShip = new Map(), used = new Set()
  function add(claim, citations) {
    const entry = { claim, citations }
    byId.set(claim.id, entry)
    if (!byShip.has(claim.slug)) byShip.set(claim.slug, [])
    byShip.get(claim.slug).push(entry)
  }
  for (const s of sources) {
    check(fields(s, ['slug', 'key', 'url', 'locator', 'family']) && bySlug.has(s.slug) &&
      sourceKeys.includes(s.key) && url(s.url) && nonempty(s.family) &&
      (nonempty(s.locator) || (s.key === 'list' && (s.locator === null || s.locator === ''))), 'claim source')
    const key = s.slug + '/' + s.key
    check(!references.has(key), 'duplicate source')
    references.set(key, s)
  }
  for (const c of claims) {
    check(fields(c, ['id', 'slug', 'field', 'value', 'status', 'sources']) &&
      typeof c.id === 'string' && digest.test(c.id) &&
      c.id === createHash('sha256').update(JSON.stringify([c.slug, c.field, c.value])).digest('hex') && !byId.has(c.id) && bySlug.has(c.slug) &&
      c.field === 'cause' && values.includes(c.value) && statuses.includes(c.status) &&
      Array.isArray(c.sources) && c.sources.length > 0 && c.sources.every((key, i) =>
        sourceKeys.includes(key) && (!i || key > c.sources[i - 1])), 'claim')
    const citations = c.sources.map((key) => {
      const ref = c.slug + '/' + key
      check(references.has(ref) && !used.has(ref), 'missing claim source or repeated citation')
      used.add(ref)
      return references.get(ref)
    })
    const independent = new Set(citations.map(s => s.family)).size > 1
    check(c.status === 'disputed' || c.status === (independent ? 'corroborated' : 'checked'), 'claim status')
    if (byShip.has(c.slug)) check(c.status === 'disputed' &&
      byShip.get(c.slug).every(entry => entry.claim.status === 'disputed'), 'conflicting claim status')
    add(c, citations)
  }
  check(used.size === references.size, 'unused claim source')
  validateDates(dates, dateFamily)
  for (const d of dates) {
    check(bySlug.get(d.slug)?.some(r => catalogYear(r.year, r.date) === d.value.slice(0, 4)),
      'date outside the catalog or wrong year')
    add(d, d.sources)
  }
  return { byId, byShip }
}

// Track quoted newlines across gzip chunks. A sticky match must consume each
// field and its separator, so a stray quote cannot silently shift a column.
const cell = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|$)/y
function parseRow(line) {
  const row = []
  cell.lastIndex = 0
  while (true) {
    const part = cell.exec(line)
    check(part && row.length < 15, 'CSV field')
    row.push(part[1] === undefined ? part[2] : part[1].replaceAll('""', '"'))
    if (!part[3]) break
  }
  check(row.length === 15, 'CSV column count')
  return row
}

async function readCSV(data, visit) {
  const stream = createGunzip()
  stream.end(data)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let line = '', quoted = false, bytes = 0, lines = 0
  function finish() {
    if (lines++ === 0) check(line === header, 'CSV header')
    else visit(parseRow(line))
    line = ''
  }
  for await (const chunk of stream) {
    bytes += chunk.length
    check(bytes <= 160 * 1024 * 1024, 'expanded CSV size')
    const text = decoder.decode(chunk, { stream: true })
    let start = 0
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '"') quoted = !quoted
      if (text[i] !== '\n' || quoted) continue
      line += text.slice(start, i)
      if (line.endsWith('\r')) line = line.slice(0, -1)
      finish()
      start = i + 1
    }
    line += text.slice(start)
    check(line.length <= 65536, 'CSV record length')
  }
  line += decoder.decode()
  check(!quoted, 'unterminated CSV quote')
  if (line) finish()
  check(lines > 0, 'empty CSV')
  return lines - 1
}

export function fold(text) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^st (?=\p{L})/u, 'saint ')
}

async function catalog(get) {
  const index = json(utf8(get('catalog/index.json').data))
  const readme = utf8(get('catalog/README.txt').data)
  check(nonempty(readme) && index.version === 1 && nonempty(index.edition) && Array.isArray(index.files) &&
    index.files.map((f) => f.id).sort().join(',') === ids.join(','), 'catalog index')
  const bySlug = new Map(), regions = new Set(), collections = new Map()
  const links = new Map()
  // Long substrings can retain the whole decompressed chunk in V8.
  const copy = (s) => s.length > 12 ? Buffer.from(s).toString() : s
  let rows = 0
  for (const file of index.files) {
    const { id } = file
    check(fields(file, ['id', 'name', 'source', 'attribution', 'license', 'licenseUrl', 'notes', 'edition',
      'total', 'rows', 'bytes', 'sha256', 'url']) && ids.includes(id) && file.url === '/data/' + id + '.csv.gz' &&
      url(file.source) && url(file.licenseUrl) && count(file.total) &&
      [file.name, file.edition, file.license, file.attribution, file.notes].every(nonempty) &&
      count(file.rows) && rows + file.rows <= 500000, 'collection ' + id)
    rows += file.rows
    const entry = get('catalog/' + id + '.csv.gz')
    verify(entry.data, file)
    collections.set(id, file)
    const credit = 'Adapted by Every Lost Ship. ' + file.attribution
    const actual = await readCSV(entry.data, (row) => {
      const [slug, name, year, date, region, type, flag, cause, status, source, origin, list, attribution, license, terms] = row
      check(validSlug(slug) && nonempty(name) && /^(?:\d{4})?$/.test(year) && source === file.name &&
        origin === file.source && attribution === credit && license === file.license && terms === file.licenseUrl,
        'catalog row in ' + id)
      if (list && !links.has(list)) {
        check(url(list), 'catalog link')
        links.set(list, list)
      }
      const record = { slug: copy(slug), name: copy(name), year, date: copy(date), region: copy(region),
        type: copy(type), flag: copy(flag), cause: copy(cause), status: copy(status), source: id,
        list_url: links.get(list) || '', search: fold(name + ' ' + year) }
      if (region) regions.add(record.region)
      const group = bySlug.get(slug)
      if (group) group.push(record)
      else bySlug.set(record.slug, [record])
    })
    check(actual === file.rows && (entry.rows === undefined || actual === entry.rows), 'row count for ' + id)
  }
  const groups = [...bySlug.values()].sort((a, b) => b.length - a.length ||
    (a[0].search < b[0].search ? -1 : a[0].search > b[0].search ? 1 : 0))
  return { edition: index.edition, readme, collections, rows, regions: [...regions].sort(), bySlug, groups }
}

export async function loadArchive(root) {
  const base = fileURLToPath(new URL('../../public/data/', import.meta.url))
  const get = root ? snapshot(root) : (path) => ({ data: readFileSync(join(base, path.slice('catalog/'.length))) })
  const data = await catalog(get)
  const notes = root ? jsonLines(get, 'notes') : (await import('../../worker/discovery/field-notes.js')).notes
  const discoveries = root ? jsonLines(get, 'discoveries') : (await import('../../worker/discovery/records.js')).records
  const claims = root ? jsonLines(get, 'claims') : []
  const sources = root ? jsonLines(get, 'sources') : []
  const dates = root ? jsonLines(get, 'dates') : []
  return { ...data, snapshot: !!root, notes, discoveries, claims, dates, ...editorial(notes, discoveries, data.bySlug),
    ...evidence(claims, sources, dates, data.bySlug) }
}
