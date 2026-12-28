// Tests must never create an index.sqlite that could be served as the real library.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { gunzipSync } from 'node:zlib'
import { openIndex } from '../research/documents/local.js'

function temporaryIndex() {
  const folder = mkdtempSync(join(tmpdir(), 'els-campaign-'))
  process.once('exit', () => rmSync(folder, { recursive: true, force: true }))
  const path = join(folder, 'fixture.sqlite')
  const db = new DatabaseSync(path)
  try {
    const data = JSON.parse(gunzipSync(readFileSync('tests/campaign-public.json.gz')))
    db.exec(readFileSync('research/documents/schema.sql', 'utf8'))
    db.exec('PRAGMA foreign_keys=ON; BEGIN')
    for (const [table, rows] of Object.entries(data)) {
      if (!rows.length) continue
      if (!/^[a-z]+$/.test(table)) throw Error('Bad fixture table')
      const insert = db.prepare('INSERT INTO ' + table + ' VALUES(' + rows[0].map(() => '?').join(',') + ')')
      for (const row of rows) insert.run(...row)
    }
    db.exec('COMMIT')
  } finally {
    db.close()
  }
  return path
}
let path
export function campaignIndex() {
  path ??= existsSync('index.sqlite') ? 'index.sqlite' : temporaryIndex()
  return openIndex(path)
}
