// Local D1 smoke test, with Miniflare 5 installed outside the project.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.url)('miniflare')
const script = readFileSync(new URL('../../worker/document-index.js', import.meta.url), 'utf8')
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    compatibilityDate: '2025-04-01',
    d1Databases: ['DOCUMENT_INDEX'],
    script: script + '\nexport default {fetch:documentIndex}',
  }),
)
try {
  const db = await mf.getD1Database('DOCUMENT_INDEX')
  // D1 exec treats each line as a separate statement. Batch prepared inserts
  // so apostrophes, colons and semicolons in publisher text survive.
  const child = spawn(
    'python3',
    ['-B', fileURLToPath(new URL('./export_sql.py', import.meta.url)), process.argv[2]],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const done = once(child, 'close')
  const statements = []
  let part = ''
  for await (const line of createInterface({ input: child.stdout })) {
    if (!line.trim() || line.startsWith('--')) continue
    part += line + ' '
    if (line.trimEnd().endsWith(';')) {
      statements.push(db.prepare(part))
      if (statements.length === 10) await db.batch(statements.splice(0))
      part = ''
    }
  }
  assert.equal(part, '')
  assert.equal((await done)[0], 0)
  if (statements.length) await db.batch(statements)
  async function query(path) {
    const r = await mf.dispatchFetch('https://local.test/api/' + path)
    assert.equal(r.status, 200, path)
    return r.json()
  }
  const manifest = await query('documents/manifest')
  assert.equal(manifest.counts.opportunity, manifest.priorityOnly ? 877 : 225473)
  for (const [table, n] of Object.entries(manifest.counts)) {
    assert.match(table, /^[a-z_]+$/)
    assert.equal((await db.prepare('SELECT count(*) n FROM ' + table).first()).n, n)
  }
  const first = await query('opportunities?priority=A&limit=24')
  assert.equal(first.opportunities.length, 24)
  const page = await query('documents/return-1906?page=14')
  assert.equal(page.ships, manifest.priorityOnly ? 12 : 15)
  assert.equal((await query(page.shipsUrl.slice(5) + '&limit=24')).ships.length, page.ships)
  assert.equal((await query('opportunities?priority=A&shared=true&limit=3')).opportunities.length, 3)
  if (!manifest.priorityOnly) {
    assert.equal((await query('opportunities?type=date&limit=24')).opportunities.length, 24)
    assert.equal((await query('opportunities?document=catalog-sa')).opportunities.length, 12)
  }
  const disputed = await query('opportunities/random?type=date&vessel=Sebago')
  assert.equal(disputed.opportunity.known.name, 'Sebago')
  assert.equal(
    (await query('documents?url=' + encodeURIComponent(page.pages[0].scan))).selected,
    page.selected,
  )
  console.log('D1 emulator passed with', manifest.counts.opportunity, 'opportunities')
} finally {
  await mf.dispose()
}
