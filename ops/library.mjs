// A separate immutable edition for the private Worker. Only populate the empty,
// pinned binding. Keep the compressed world atlas and the research DB separate.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cloud, names, workerName, dir, wrangler } from './cloud.mjs'
import { target, guard, configure, sql, config } from './target.mjs'
const library = 'DOCUMENT_INDEX'
const pinned = '5874d9cee0989eae0e96c1443939abb7356ed314e1d1a79a879230a296090e63'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
export function verifyBinding(info) {
  assert.equal(names[library], workerName + '-library-' + pinned.slice(0, 8))
  assert.equal(names[library], info.name)
  assert.equal(info.uuid, target.bindings[library])
  assert.equal(new Set(Object.values(target.bindings)).size, 3)
}
export async function libraryCheck() {
  const [manifest] = await sql(library, "SELECT value FROM snapshot WHERE key='manifest'")
  assert.equal(hash(manifest.value), pinned, 'Research manifest mismatch')
  const { counts } = JSON.parse(manifest.value)
  assert.equal(counts.opportunity, 225473)
  const tables = await sql(
    library,
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
  )
  const allowed = [...Object.keys(counts), 'prompt', 'snapshot'].sort()
  assert.deepEqual(tables.map((x) => x.name).sort(), allowed)
  assert(allowed.every((x) => /^[a-z_]+$/.test(x)))
  const [sizes] = await sql(
    library,
    'SELECT ' + allowed.map((t) => '(SELECT count(*) FROM ' + t + ') AS ' + t).join(','),
  )
  assert.deepEqual(sizes, { ...counts, prompt: 25, snapshot: 1 })
  const [checks] = await sql(
    library,
    `SELECT
  (SELECT count(*) FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%') indexes,
  (SELECT count(*) FROM opportunity WHERE priority='A' AND year IS NOT NULL) deck,
  (SELECT count(*) FROM opportunity o JOIN subject s ON s.id=o.subject JOIN citation c ON c.subject=o.subject JOIN edition e ON c.edition=e.id JOIN document d ON e.document=d.id WHERE o.key=? AND s.name=? AND s.year=? AND c.basis='report_candidate' AND d.collection='maib') sample`,
    ['gap-priscilla-2018-8323bfdf2f1e', 'Priscilla', 2018],
  )
  assert.deepEqual(checks, { indexes: 18, deck: 877, sample: 1 })
  console.log('Pinned research library verified', counts.opportunity, 'questions', checks.deck, 'priority')
  return { sizes, checks }
}
async function install() {
  await guard()
  const db = await cloud('/d1/database/' + target.bindings[library])
  verifyBinding(db)
  const existing = await sql(
    library,
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  )
  if (existing.length) return libraryCheck()
  assert(!db.file_size || db.file_size < 500000, 'Expected a new library only')
  const local = process.env.DOCUMENT_INDEX_FILE || 'index.sqlite'
  const file = dir + 'pinned-library-' + pinned.slice(0, 8) + '.sql'
  const fd = fs.openSync(file, 'wx', 0o600)
  try {
    try {
      execFileSync('python3', ['-B', 'research/documents/export_sql.py', local], {
        stdio: ['ignore', fd, 'inherit'],
      })
    } finally {
      fs.closeSync(fd)
    }
    assert.equal(
      hash(fs.readFileSync(file)),
      'd362be11c0764331edd1d5185993439cd0ec439c2a162635a416059a3dd9bfff',
      'Export differs from the sealed historical snapshot. Never import into a bound mutable database.',
    )
    const state = await guard()
    assert.equal(state.bindings[library], db.uuid)
    if (state.exists) {
      const settings = await cloud('/workers/scripts/' + workerName + '/settings')
      assert(
        !settings.bindings.some((x) => x.type === 'd1' && (x.name === library || x.id === db.uuid)),
        'Refusing to fill a live binding',
      )
    }
    assert.equal(
      (
        await sql(
          library,
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
        )
      ).length,
      0,
    )
    configure()
    wrangler(['d1', 'execute', names[library], '--remote', '--config', config, '--file', file, '--yes'], true)
  } finally {
    fs.unlinkSync(file)
  }
  await libraryCheck()
}
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  assert(['check', 'install'].includes(process.argv[2]))
  if (process.argv[2] === 'install') await install()
  else {
    await guard()
    await libraryCheck()
  }
}
