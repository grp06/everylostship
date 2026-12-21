import { dir, wrangler, workerName, names, status, cloud } from './cloud.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
export const target = JSON.parse(fs.readFileSync(dir + 'target.json'))
export const config = dir + 'wrangler.json'
export async function guard() {
  const actual = await status()
  assert.equal(actual.host, target.host)
  assert.deepEqual(actual.bindings, target.bindings)
  for (const k of Object.keys(names)) {
    const id = target.bindings[k]
    assert(
      /^[a-f0-9-]{36}$/.test(id) && !fs.readFileSync('wrangler.toml', 'utf8').includes(id),
      'Unsafe binding',
    )
  }
  assert.equal(target.host, 'everylostship-staging.gpickett00.workers.dev')
  return actual
}
export function configure(release = 'preflight') {
  const opts = {
    name: workerName,
    main: '../worker/release.js',
    compatibility_date: '2026-05-01',
    workers_dev: true,
    preview_urls: false,
    triggers: { crons: ['17 3 * * *'] },
    assets: { directory: './assets', binding: 'ASSETS', run_worker_first: true, html_handling: 'none' },
    vars: {
      AUTH_MODE: 'google',
      GOOGLE_CLIENT_ID: '131268047113-to29hn2hm0snlmmtpj7amvtmrg4sptfk.apps.googleusercontent.com',
      PACKED: '1',
      WORLD_INDEX: '1',
      WORLD_TOTALS: '1',
      STAGING_HOST: target.host,
      RELEASE: release,
      PARALLEL_DAILY_LIMIT: '0',
    },
    d1_databases: Object.entries(names).map(([binding, database_name]) => ({
      binding,
      database_name,
      database_id: target.bindings[binding],
    })),
    ratelimits: [{ name: 'LIMIT', namespace_id: '924651', simple: { limit: 60, period: 60 } }],
  }
  fs.writeFileSync(config, JSON.stringify(opts, null, 2))
}
export async function sql(binding, sql, params = []) {
  assert(Object.hasOwn(names, binding))
  const [r] = await cloud('/d1/database/' + target.bindings[binding] + '/query', { sql, params })
  assert(r.success)
  return r.results
}
export function execute(db, file) {
  assert(Object.hasOwn(names, db))
  configure()
  wrangler(['d1', 'execute', names[db], '--remote', '--config', config, '--file', file, '--yes'])
}
export async function catalogCheck() {
  const [counts] = await sql(
    'CATALOG',
    `SELECT (SELECT count(*) FROM blocks) blocks,(SELECT count(*) FROM atlas) atlas,(SELECT count(*) FROM gazetteer) towns,(SELECT sum(records) FROM world_totals) totals`,
  )
  assert.deepEqual(counts, { blocks: 12380, atlas: 43049, towns: 70558, totals: 43049 })
  console.log('Catalog verified', counts)
}
if (process.argv[2] === 'catalog') {
  await guard()
  const existing = await sql('CATALOG', "SELECT name FROM sqlite_master WHERE name='blocks'")
  if (!existing.length) execute('CATALOG', dir + 'catalog.sql')
  await catalogCheck()
}
