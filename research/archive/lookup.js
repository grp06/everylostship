import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { coverage, load, normalize } from './index.js'
import { search } from './search.js'
import catalog from '../../public/data/index.json' with { type: 'json' }

export const sources = {
  returns: 'Lloyd’s casualty returns',
  maib: 'UK Marine Accident Investigation Branch report titles',
  das: 'Huygens Dutch-Asiatic Shipping voyages',
  mupc: 'Michigan Underwater Preserves Council',
  ...Object.fromEntries(catalog.files.map(file => [file.id, file.name])),
  register: 'Lloyd’s Register of Shipping OCR'
}

export function openLibrary(folder) {
  const db = new DatabaseSync(join(folder, 'library.sqlite'), { readOnly: true })
  try {
    if (db.prepare('PRAGMA user_version').get().user_version !== 2) throw new Error('Rebuild the library')
    const hasRegister = !!db.prepare("SELECT 1 FROM imports WHERE file LIKE '%_djvu.txt' OR file LIKE '%_hocr_searchtext.txt.gz' LIMIT 1").get()
    let data
    return { db, hasRegister, get data() { return data ??= load(folder) } }
  } catch (error) {
    db.close()
    throw error
  }
}

export function inventory({ db, data }) {
  const scans = coverage(data)
  const tables = db.prepare(`
    SELECT source, count(*) AS records, min(start) AS earliest, max(end) AS latest,
           count(*) - count(start) AS undated FROM documents WHERE source != 'register'
    GROUP BY source ORDER BY source`).all()
  const volumes = db.prepare(`
    SELECT json_extract(detail,'$.item') AS item, min(start) AS start, max(end) AS end,
           count(*) AS units, min(json_extract(detail,'$.leaf')) IS NOT NULL AS paged
    FROM documents WHERE source='register' GROUP BY item ORDER BY start,item`).all()
  return {
    returns: {
      volumes: scans.length, pages: scans.reduce((n, v) => n + v.pages, 0),
      searchable: scans.reduce((n, v) => n + v.searchable, 0), editions: scans
    },
    register: {
      volumes: volumes.length,
      leaves: volumes.filter(v => v.paged).reduce((n, v) => n + v.units, 0),
      transcriptBlocks: volumes.filter(v => !v.paged).reduce((n, v) => n + v.units, 0),
      editions: volumes
    },
    collections: tables.map(v => ({ ...v, title: sources[v.source] }))
  }
}

// Use a literal phrase. Never interpret the caller's input as FTS syntax.
export function lookup(library, { name, year, source, limit, offset = 0, variants = false }) {
  const { db, hasRegister } = library
  if (!name || !/\p{L}/u.test(name) || name.length > 100 || normalize(name).length < 2) {
    throw new Error('Supply a ship name or phrase of 2 to 100 characters')
  }
  if (year !== undefined && !/^[12]\d{3}$/.test(year)) throw new Error('Use a four-digit year')
  if (source && !Object.hasOwn(sources, source)) throw new Error('Unknown collection')
  const scanLimit = limit ?? 10
  limit ??= 5
  if (![limit, offset].every(n => /^\d{1,7}$/.test(n)) || +limit < 1 || +limit > 100) {
    throw new Error('Use a limit from 1 to 100 and a nonnegative offset')
  }
  if (source === 'register' && !hasRegister) throw new Error('Register OCR was omitted from this build')
  if (variants && source && source !== 'returns') throw new Error('Variants apply only to casualty returns')
  const data = !source || source === 'returns' ? library.data : []
  const hasReturns = data.some(v => !year || v.year === String(year))
  if (source === 'returns' && !hasReturns) throw new Error('No casualty volume indexed for that year')
  const selected = (source ? [source] : Object.keys(sources)).filter(key =>
    (key !== 'register' || hasRegister) && (key !== 'returns' || hasReturns))
  const hits = {}
  const totals = {}
  const last = +offset + +limit
  if (hasReturns) {
    const result = search(data, { year, name, variants })
    hits.returns = result.hits.slice(+offset, +offset + +scanLimit)
    totals.returns = result.hits.length
  }
  if (source !== 'returns') {
    const statement = db.prepare(`
      WITH matches AS (
        SELECT d.*, count(*) OVER (PARTITION BY source) AS total,
               row_number() OVER (PARTITION BY source ORDER BY label = ? COLLATE NOCASE DESC, start IS NULL, start, id) AS n
        FROM words JOIN documents d ON d.id = words.rowid
        WHERE words MATCH ? AND (? IS NULL OR source = ?)
          AND (? IS NULL OR (start <= ? AND end >= ?)
               OR id IN (SELECT id FROM mentions WHERE year = ?))
      )
      SELECT * FROM matches WHERE n > ? AND n <= ? ORDER BY n`)
    const phrase = '"' + name.replaceAll('"', '""') + '"'
    const y = year ? Number(year) : null
    for (const row of statement.all(name, phrase, source || null, source || null, y, y, y, y, +offset, last)) {
      totals[row.source] = row.total
      const { source: key, label, url, start, end, detail } = row
      const record = { label, url, year: start, ...JSON.parse(detail) }
      if (end !== start) record.through = end
      if (key === 'das' && y && start !== y) record.yearMatch = 'date mentioned in voyage notes'
      hits[key] ??= []
      hits[key].push(record)
    }
  }
  const results = selected.filter(key => hits[key]?.length).map(key => ({
    source: key, collection: sources[key], total: totals[key], hits: hits[key],
    ...(+offset + hits[key].length < totals[key] ? { nextOffset: +offset + hits[key].length } : {})
  }))
  return {
    searched: selected, results,
    caution: 'Leads only. Check the original row. Register years describe editions, voyage years describe departures. A register mention alone cannot establish a loss. Sources can overlap.'
  }
}

if (import.meta.main) {
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      coverage: { type: 'boolean' }, name: { type: 'string' }, year: { type: 'string' }, source: { type: 'string' },
      limit: { type: 'string' }, offset: { type: 'string' }, variants: { type: 'boolean' }
    } })
    if (positionals.length !== 1 || (!values.coverage && !values.name)) throw new Error(
      'node research/archive/lookup.js INDEX_DIR --coverage | --name NAME [--year YYYY] [--source ' +
      Object.keys(sources).join('|') + '] [--limit N] [--offset N] [--variants]')
    const library = openLibrary(positionals[0])
    try { console.log(JSON.stringify(values.coverage ? inventory(library) : lookup(library, values), null, 2)) }
    finally { library.db.close() }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
