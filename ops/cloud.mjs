import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
export const workerName = 'everylostship-staging'
export const names = {
  DB: workerName + '-research',
  CATALOG: workerName + '-catalog',
  DOCUMENT_INDEX: workerName + '-library-5874d9ce',
}
export const dir = '.staging/'
const cli = process.env.WRANGLER || 'wrangler'
export const wrangler = (args, quiet = false) =>
  execFileSync(
    cli.endsWith('.js') ? process.execPath : cli,
    [...(cli.endsWith('.js') ? [cli] : []), ...args],
    {
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' },
      encoding: 'utf8',
      stdio: quiet ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    },
  )
let cred
export async function cloud(path, body) {
  if (!cred) {
    const accounts = JSON.parse(wrangler(['whoami', '--json'], true)).accounts
    assert(accounts.length === 1, 'Use a profile with one account')
    const { token } = JSON.parse(wrangler(['auth', 'token', '--json'], true))
    cred = { id: accounts[0].id, token }
  }
  const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + cred.id + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + cred.token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    redirect: 'error',
  })
  const r = await response.json()
  if (!r.success) throw Error(response.status + ' ' + JSON.stringify(r.errors).slice(0, 300))
  return r.result
}
export async function status() {
  const sub = (await cloud('/workers/subdomain')).subdomain
  assert(/^[a-z0-9-]+$/.test(sub))
  const host = workerName + '.' + sub + '.workers.dev'
  const exists = (await cloud('/workers/scripts')).some((w) => w.id === workerName)
  const dbs = await cloud('/d1/database?per_page=100')
  const bindings = {}
  for (const [name, label] of Object.entries(names)) {
    const found = dbs.find((d) => d.name === label)
    if (found) bindings[name] = found.uuid
  }
  return { host, exists, bindings }
}
async function setup() {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.chmodSync(dir, 0o700)
  const s = await status()
  console.log('Staging inventory', s.host, s.exists, Object.keys(s.bindings))
  if (process.argv[2] !== 'create') return
  const file = dir + 'target.json'
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : null
  assert(!s.exists || saved?.deployed, 'Unrecognized existing Worker')
  assert(!saved || saved.host === s.host)
  assert.equal(s.host, 'everylostship-staging.gpickett00.workers.dev')
  if (s.exists) {
    assert(Object.entries(saved.bindings).every(([k, v]) => v && s.bindings[k] === v))
  }
  for (const [name, label] of Object.entries(names)) {
    if (s.bindings[name])
      assert.equal(s.bindings[name], saved?.bindings[name], 'Cannot adopt an existing database')
    else {
      assert(!saved?.bindings[name])
      assert(label.startsWith(workerName + '-'))
      // Never fill in a missing mutable binding on a deployed Worker.
      if (s.exists) {
        assert.equal(name, 'DOCUMENT_INDEX')
        const actual = await cloud('/workers/scripts/' + workerName + '/deployments')
        const latest = actual.deployments[0].versions
        assert.equal(latest.length, 1)
        assert.match(saved.deployed, /^[a-f0-9-]{36}$/)
        assert.equal(latest[0].version_id, saved.deployed)
        const settings = await cloud('/workers/scripts/' + workerName + '/settings')
        const bound = settings.bindings.filter((x) => x.type === 'd1')
        assert.equal(bound.length, Object.keys(saved.bindings).length)
        for (const { name, id } of bound) assert.ok(id && id === saved.bindings[name])
        assert.deepEqual(s.bindings, saved.bindings)
      }
      const db = await cloud('/d1/database', { name: label })
      assert(!fs.readFileSync('wrangler.toml', 'utf8').includes(db.uuid))
      assert.equal(db.name, label)
      assert.match(db.uuid, /^[a-f0-9-]{36}$/)
      assert(!Object.values(s.bindings).includes(db.uuid))
      s.bindings[name] = db.uuid
      console.log('Created', label)
      fs.writeFileSync(file, JSON.stringify({ ...saved, ...s }, null, 2), { mode: 0o600 })
    }
  }
  const secretPath = dir + 'secrets.json'
  if (!fs.existsSync(secretPath)) {
    assert(process.env.ADMIN_EMAIL?.includes('@'), 'Set ADMIN_EMAIL for the first setup')
    fs.writeFileSync(
      secretPath,
      JSON.stringify({
        ADMIN_EMAIL: process.env.ADMIN_EMAIL,
        ...Object.fromEntries(['STAGE_KEY', 'OPS_KEY'].map((k) => [k, randomBytes(32).toString('hex')])),
      }),
      { mode: 0o600, flag: 'wx' },
    )
  }
}
if (['create', 'inspect'].includes(process.argv[2])) await setup()
