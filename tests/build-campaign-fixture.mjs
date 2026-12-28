// Rebuild from the public document index. No reads of the contribution database,
// OCR, article bodies, archive caches, owner data or private handoffs.
import { DatabaseSync } from 'node:sqlite'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { namesakes } from '../worker/campaign-names.js'

const db = new DatabaseSync('index.sqlite', { readOnly: true })
db.exec(`
  CREATE TEMP TABLE picked(id INTEGER PRIMARY KEY);
  CREATE TEMP TABLE keys(key TEXT PRIMARY KEY);
  INSERT INTO picked SELECT subject FROM opportunity WHERE priority='A';
`)
const key = db.prepare('INSERT OR IGNORE INTO keys VALUES(?)')
for (const path of globSync([
  'tests/campaign*.js',
  'worker/campaign*.*',
  'ops/campaign-smoke.mjs',
  'research/campaign/*.json',
])) {
  for (const match of readFileSync(path, 'utf8').matchAll(/\b(?:gap|compare|record|review)-[a-z0-9-]+/g))
    key.run(match[0])
}
db.exec(`
  INSERT OR IGNORE INTO picked SELECT subject FROM opportunity JOIN keys USING(key);
  INSERT OR IGNORE INTO picked SELECT id FROM subject JOIN keys ON slug=substr(key,8) WHERE key LIKE 'record-%';
  INSERT OR IGNORE INTO picked SELECT related FROM opportunity WHERE subject IN picked AND related IS NOT NULL;
`)
// Keep all potential namesakes in the original query, even if no opportunity
// exists for a ship. Dropping a variant spelling can expose an ambiguous hint.
const add = db.prepare('INSERT OR IGNORE INTO picked SELECT id FROM subject WHERE slug=?')
const reader = {
  all(sql, ...args) {
    const candidates = db.prepare(sql).all(...args)
    for (const row of candidates) add.run(row.slug)
    return candidates
  },
}
const records = db
  .prepare('SELECT name vessel,slug,year FROM subject JOIN picked USING(id) WHERE year IS NOT NULL')
  .all()
for (const record of records) await namesakes(reader, record)
db.exec(`
  CREATE TEMP TABLE pages AS SELECT DISTINCT edition,number FROM citation WHERE subject IN picked;
  CREATE INDEX page_terms ON pages(edition,number);
  CREATE TEMP TABLE versions AS SELECT edition FROM pages UNION SELECT edition FROM interpretation WHERE subject IN picked;
`)
// Public metadata, source and license credits and the relationships exercised by tests.
const filters = {
  collection: '1',
  document: 'id IN (SELECT document FROM edition WHERE id IN versions)',
  edition: 'id IN versions',
  leaf: '(edition,number) IN pages OR id IN (SELECT page FROM interpretation WHERE subject IN picked AND page IS NOT NULL)',
  totals: '(edition,number) IN pages',
  subject: 'id IN picked',
  citation: 'subject IN picked',
  interpretation: 'subject IN picked',
  connection: 'candidate IN picked AND case_id IN picked',
  prompt: '1',
  opportunity: 'subject IN picked AND (related IS NULL OR related IN picked)',
}
const data = {}
for (const [table, where] of Object.entries(filters)) {
  const stmt = db.prepare('SELECT * FROM ' + table + ' WHERE ' + where)
  stmt.setReturnArrays(true)
  data[table] = stmt.all().sort()
}
db.close()
writeFileSync('tests/campaign-public.json.gz', gzipSync(JSON.stringify(data), { level: 9 }))
