import { sql, execute, guard, configure, config, catalogCheck } from './target.mjs'
import { wrangler, names, dir } from './cloud.mjs'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { verifyCampaign } from './campaign-audit.mjs'

export function exportResearch() {
  configure()
  const path = dir + 'snapshot-' + Date.now()
  const old = process.umask(0o077)
  try {
    // Export URL is a temporary capability. Suppress CLI output and protect local backups.
    wrangler(
      [
        'd1',
        'export',
        names.DB,
        '--config',
        config,
        '--remote',
        '--compatibility',
        'sqlite3_cli_only',
        '--output',
        path + '.sql',
        '--skip-confirmation',
      ],
      true,
    )
    const fd = fs.openSync(path + '.sql', 'r')
    try {
      execFileSync('sqlite3', ['-bail', path + '.sqlite'], { stdio: [fd, 'ignore', 'pipe'] })
    } finally {
      fs.closeSync(fd)
    }
    const db = new DatabaseSync(path + '.sqlite', { readOnly: true })
    try {
      assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
      assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
      assert(db.prepare('SELECT count(*) n FROM ops_migrations').get().n > 0)
      db.prepare('SELECT count(*) FROM research_fts').get()
      // Older backups must remain restorable during the first campaign upgrade.
      if (db.prepare("SELECT 1 FROM ops_migrations WHERE name='campaign-roots'").get()) {
        console.log('Verified campaign replay', JSON.stringify(verifyCampaign(db)))
      }
    } finally {
      db.close()
    }
    fs.unlinkSync(path + '.sql')
    console.log('Verified offline research backup', path + '.sqlite')
  } finally {
    process.umask(old)
  }
}
export function backup() {
  configure()
  const saved = {}
  for (const [db, name] of Object.entries(names)) {
    const info = JSON.parse(wrangler(['d1', 'time-travel', 'info', name, '--config', config, '--json'], true))
    assert(info.bookmark, 'No D1 recovery bookmark')
    saved[db] = { name, bookmark: info.bookmark }
  }
  const path = dir + 'recovery-' + Date.now() + '.json'
  fs.writeFileSync(path, JSON.stringify(saved, null, 2), { mode: 0o600, flag: 'wx' })
  console.log('Recovery points saved', path)
  return path
}
export async function migrate() {
  await guard()
  await catalogCheck()
  backup()
  const ledger =
    'CREATE TABLE IF NOT EXISTS ops_migrations (name TEXT PRIMARY KEY,sha TEXT NOT NULL,applied INTEGER NOT NULL);'
  const exists = await sql('DB', "SELECT name FROM sqlite_master WHERE name='ops_migrations'")
  if (exists.length) exportResearch()
  const prior = exists.length ? await sql('DB', 'SELECT name,sha FROM ops_migrations ORDER BY rowid') : []
  const pending = []
  let i = 0
  for (const name of ['schema', 'coast', 'research', 'accounts', 'discovery', 'welcome', 'ops', 'archive', 'recognition', 'peer', 'campaign', 'campaign-feed', 'campaign-intake', 'campaign-references', 'campaign-joint', 'campaign-checks', 'campaign-roots', 'campaign-lookup', 'expeditions', 'volunteer/schema', 'donate/schema', 'impact/schema', 'evidence-review', 'donate/retention', 'open', 'donate/publication', 'open-dates', 'transcription']) {
    const file = fs.readFileSync('worker/' + name + '.sql', 'utf8')
    const sha = createHash('sha256').update(file).digest('hex')
    if (i < prior.length)
      assert.deepEqual(prior[i], { name, sha }, 'Migration history changed. Append a migration.')
    else pending.push(file, `INSERT INTO ops_migrations VALUES('${name}','${sha}',unixepoch());`)
    i++
  }
  assert(i >= prior.length)
  if (pending.length) {
    const path = dir + 'migration.sql'
    fs.writeFileSync(path, [ledger, ...pending].join('\n'))
    execute('DB', path)
  }
  assert.equal((await sql('DB', 'SELECT name FROM ops_migrations')).length, i)
  assert.equal((await sql('DB', 'PRAGMA foreign_key_check')).length, 0)
  console.log('Schema verified, migrations applied:', pending.length / 2)
}
if (process.argv[2] === 'migrate') await migrate()
