import { closeSync, openSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { columns } from './catalog.mjs'
import { check, output } from './files.mjs'
import { inspect } from './verify.mjs'

const schema = `
  CREATE TABLE catalog(collection TEXT, source_row INTEGER, ${columns.map(k => k + ' TEXT').join(', ')},
    PRIMARY KEY(collection, source_row)) WITHOUT ROWID;
  CREATE TABLE collections(id TEXT PRIMARY KEY, name TEXT, source TEXT, attribution TEXT, license TEXT,
    licenseUrl TEXT, notes TEXT, edition TEXT, total INTEGER, rows INTEGER, bytes INTEGER, sha256 TEXT, url TEXT);
  CREATE TABLE metadata(key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE claims(id TEXT PRIMARY KEY, slug TEXT, field TEXT, value TEXT, status TEXT, sources TEXT);
  CREATE TABLE sources(slug TEXT, key TEXT, url TEXT, locator TEXT, family TEXT, PRIMARY KEY(slug,key));
  CREATE TABLE claim_sources(id TEXT, slug TEXT, key TEXT, PRIMARY KEY(id,key),
    FOREIGN KEY(id) REFERENCES claims(id), FOREIGN KEY(slug,key) REFERENCES sources(slug,key));
  CREATE TABLE notes(slug TEXT PRIMARY KEY, name TEXT, topic TEXT, date TEXT, place TEXT,
    finding TEXT, "limit" TEXT, question TEXT, sources TEXT);
  CREATE TABLE discoveries(slug TEXT, name TEXT, year INTEGER, mission TEXT, disputed TEXT,
    credit TEXT, question TEXT, answer TEXT, evidence TEXT, followups TEXT, PRIMARY KEY(slug,mission));
  CREATE TABLE links(kind TEXT, slug TEXT, mission TEXT, position INTEGER, title TEXT,
    url TEXT, locator TEXT, text TEXT);
`

function csvCell(value) {
  let text = String(value ?? '')
  if (/^[=+@-]/.test(text.normalize('NFKC').trimStart())) text = "'" + text
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

// Write each table once, using the SQLite column order for the paired CSV.
async function table(db, out, name, write) {
  const names = db.prepare('PRAGMA table_info(' + name + ')').all().map(col => col.name)
  const insert = db.prepare('INSERT INTO ' + name + ' VALUES (' + names.map(() => '?').join(',') + ')')
  const fd = openSync(join(out, name + '.csv'), 'wx')
  let buffer = names.join(',') + '\r\n'
  const append = row => {
    insert.run(...row)
    buffer += row.map(csvCell).join(',') + '\r\n'
    if (buffer.length > 256 * 1024) {
      writeFileSync(fd, buffer)
      buffer = ''
    }
  }
  try {
    const result = await write(append, names)
    writeFileSync(fd, buffer)
    return result
  } finally {
    closeSync(fd)
  }
}

function links(data) {
  const result = []
  for (const { slug, sources } of data.notes)
    sources.forEach((s, i) => result.push({ kind: 'note', slug, position: i + 1, ...s }))
  for (const { slug, mission, evidence, followups } of data.discoveries) {
    evidence.forEach((s, i) => result.push({ kind: 'discovery', slug, mission, position: i + 1, ...s }))
    followups.forEach((s, i) => result.push({
      kind: 'followup', slug, mission, position: i + 1, title: s.question, url: s.source, text: s.method,
    }))
  }
  return result
}

export function convert(root, dest) {
  return output(dest, async stage => {
    const db = new DatabaseSync(join(stage, 'everylostship.sqlite'))
    try {
      db.exec('PRAGMA temp_store = MEMORY; BEGIN;' + schema)
      const data = await table(db, stage, 'catalog', append =>
        inspect(root, { visit: (id, number, row) => append([id, number, ...row]) }))
      if (data.dates) db.exec(`
        CREATE TABLE dates(id TEXT PRIMARY KEY, slug TEXT, field TEXT, value TEXT, status TEXT, sources TEXT);
        CREATE INDEX dates_slug ON dates(slug);
        CREATE TABLE date_sources(id TEXT REFERENCES dates(id), url TEXT, family TEXT,
          PRIMARY KEY(id, url), UNIQUE(id, family));
      `)
      const tables = {
        metadata: [
          { key: 'edition', value: data.index.edition },
          { key: 'catalog_readme', value: data.readme },
          { key: 'rights', value: 'Apache-2.0 covers code only. Keep collection credits and terms. Editorial prose retains its original rights.' },
        ],
        collections: data.index.files,
        notes: data.notes,
        discoveries: data.discoveries,
        links: links(data),
        sources: data.sources,
        claims: data.claims,
        claim_sources: data.claims.flatMap(({ id, slug, sources }) => sources.map(key => ({ id, slug, key }))),
      }
      if (data.dates) {
        tables.dates = data.dates
        tables.date_sources = data.dates.flatMap(({ id, sources }) => sources.map(s => ({ id, ...s })))
      }
      for (const [name, rows] of Object.entries(tables)) {
        await table(db, stage, name, (append, names) => {
          for (const row of rows)
            append(names.map(k => Array.isArray(row[k]) ? JSON.stringify(row[k]) : row[k] ?? null))
        })
      }
      db.exec(`
        CREATE INDEX catalog_slug ON catalog(slug);
        CREATE INDEX catalog_name ON catalog(name COLLATE NOCASE);
        CREATE INDEX claims_slug ON claims(slug);
        CREATE INDEX links_slug ON links(slug);
        COMMIT;
      `)
      writeFileSync(join(stage, 'README.txt'), data.readme)
      return data.index.files.reduce((sum, item) => sum + item.rows, 0)
    } finally {
      db.close()
    }
  }, root)
}

if (import.meta.main) {
  check(process.argv.length === 4, 'Usage: node convert.mjs DIRECTORY OUTPUT_DIRECTORY')
  const count = await convert(process.argv[2], process.argv[3])
  console.log('Converted', count, 'catalog rows')
}
