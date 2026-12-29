// Run with ELS_RUNTIME_MODULES pointing at Wrangler's node_modules.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { apply } from './google-d1.js'
const load = createRequire(import.meta.url)
const modules = process.env.ELS_RUNTIME_MODULES
const { Miniflare, convertV4MiniflareOptions } = load(resolve(modules, 'miniflare'))
const { buildSync } = load(resolve(modules, 'esbuild'))
const bundle = buildSync({
  entryPoints: ['worker/index.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  write: false,
})
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: '127.0.0.1',
    workers: [
      {
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: '2026-05-01',
        d1Databases: ['DB'],
        outboundService() {
          throw Error('Unexpected external request')
        },
      },
    ],
  }),
)
try {
  const db = await mf.getD1Database('DB')
  for (const name of ['schema', 'donate/schema']) await apply(db, 'worker/' + name + '.sql')
  const origin = 'https://everylostship.com'
  const post = (action, body = {}, key) =>
    mf.dispatchFetch(origin + '/api/donate/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
      body: JSON.stringify(body),
    })
  const grants = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const res = await post('start')
      assert.equal(res.status, 201)
      return res.json()
    }),
  )
  assert.equal(new Set(grants.map((g) => g.task.id)).size, 5)
  const report = { outcome: 'unresolved', summary: 'Fixture report with no independent match.' }
  const file = () => post('file', report, grants[0].key)
  const pair = await Promise.all([file(), file()])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 201])
  const first = await pair[0].json()
  assert.deepEqual(await pair[1].json(), first)
  assert.equal(
    (await post('file', { ...report, summary: 'Changed report on a repeated submission.' }, grants[0].key))
      .status,
    409,
  )
  const html = await (await mf.dispatchFetch(first.receipt)).text()
  assert(
    html.includes(grants[0].task.name) && !html.includes(first.claimCode) && !html.includes(report.summary),
  )
  console.log('PASS guest issuance, concurrent replay, conflict, anonymous receipt on local D1')
} finally {
  await mf.dispose()
}
