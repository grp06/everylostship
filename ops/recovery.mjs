// The target IDs cannot be supplied by environment, configuration or arguments.
// Only a newly created unbound database with this invocation's random name can be restored.
import { randomBytes } from 'node:crypto'
import { cloud, workerName, wrangler } from './cloud.mjs'
import { guard, configure, config, target } from './target.mjs'
import assert from 'node:assert/strict'
await guard()
configure()
const marker = randomBytes(12).toString('hex')
const name = workerName + '-drill-' + marker
const created = await cloud('/d1/database', { name })
assert.equal(created.name, name)
assert.match(created.uuid, /^[a-f0-9-]{36}$/)
assert(!Object.values(target.bindings).includes(created.uuid))
const path = '/d1/database/' + created.uuid
async function query(sql, params = []) {
  const [data] = await cloud(path + '/query', { sql, params })
  assert(data.success)
  return data.results
}
try {
  await query('CREATE TABLE rehearsal (marker TEXT PRIMARY KEY)')
  await query('INSERT INTO rehearsal VALUES(?)', [marker])
  const { bookmark } = await cloud(path + '/time_travel/bookmark')
  assert(bookmark)
  await query("UPDATE rehearsal SET marker='changed'")
  assert.equal((await query('SELECT marker FROM rehearsal'))[0].marker, 'changed')
  const result = await cloud(path + '/time_travel/restore?bookmark=' + encodeURIComponent(bookmark), {})
  assert(result.previous_bookmark)
  assert.equal((await query('SELECT marker FROM rehearsal'))[0].marker, marker)
  console.log('PASS remote D1 Time Travel restored a disposable database')
} finally {
  const existing = await cloud(path)
  assert.equal(existing.name, name)
  assert.equal(existing.uuid, created.uuid)
  wrangler(['d1', 'delete', name, '--config', config, '--skip-confirmation'], true)
  assert(!(await cloud('/d1/database?per_page=100')).some((x) => x.uuid === created.uuid))
  console.log('PASS removed temporary rehearsal database')
}
