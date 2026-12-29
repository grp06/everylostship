import { campaignSmoke } from './campaign-smoke.mjs'
import { target, guard } from './target.mjs'
import { dir } from './cloud.mjs'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { setTimeout as wait } from 'node:timers/promises'

export async function smoke(release, library = false) {
  assert.equal(target.host, 'everylostship-staging.gpickett00.workers.dev')
  const origin = 'https://' + target.host
  const { STAGE_KEY, OPS_KEY } = JSON.parse(readFileSync(dir + 'secrets.json'))
  const reader = { 'x-stage-access': STAGE_KEY }
  const admin = { ...reader, 'x-ops-access': OPS_KEY }
  async function get(path, headers = {}, status = 200, body) {
    let res
    for (let i = 0; i < 5; i++) {
      res = await fetch(origin + path, {
        headers,
        redirect: status === 308 ? 'manual' : 'error',
        signal: AbortSignal.timeout(18000),
        method: body ? 'POST' : 'GET',
        body,
      })
      if (body || res.status !== 404 || res.headers.has('x-robots-tag')) break
      await wait(2500)
    }
    assert.equal(res.status, status, path + ' returned ' + res.status)
    assert.match(res.headers.get('cache-control') || '', /no-store/)
    assert.match(res.headers.get('x-robots-tag') || '', /noindex/)
    return res
  }
  // Edges can briefly alternate between two versions during a rollout.
  // Only retry a successful authenticated read of a stale release. Never
  // swallow a bad status, missing privacy header or access control failure.
  async function currentReport() {
    let consecutive = 0
    for (let n = 0; n < 20; n++) {
      const report = await (await get('/api/ops', admin)).json()
      assert.equal(report.ceiling, 0)
      if (!release) return report
      consecutive = report.release === release ? consecutive + 1 : 0
      if (consecutive === 2) return report
      if (n === 19) throw Error('Staging did not stabilize on ' + release + ', last saw ' + report.release)
      await wait(consecutive ? 1000 : 3000)
    }
  }
  const locked = await get('/', { accept: 'text/html' }, 401)
  assert.match(await locked.text(), /Private preview/)
  await currentReport()
  for (const path of [
    '/ops',
    '/ops.js',
    '/api/ops',
    '/api/atlas/world',
    '/atlas/boat.webp',
    '/atlas.html',
    '/discover',
    '/discover/record/cb-barge',
    '/api/coast/record?question=cb-barge',
  ])
    await get(path, {}, 401)
  await get('/guide/sources.bin', reader, 404)
  await get('/api/coast/archive', {}, 401, '{}')
  await get('/api/ops', reader, 403)
  await get('/ops', reader, 403)
  await get('/api/ops', { 'x-ops-access': OPS_KEY }, 401)
  await get(
    '/api/ops',
    { ...admin, origin: 'https://cross.invalid', 'content-type': 'application/json' },
    403,
    '{}',
  )
  const c = await get('/api/auth/challenge', { origin, 'content-type': 'application/json' }, 200, '{}')
  assert.match((await c.json()).clientId, /^131268047113-to29hn2h/)
  const cases = await get('/discover', reader, 308)
  assert.equal(cases.headers.get('location'), '/wrecks?view=cases')
  for (const path of ['/', '/atlas.html', '/wrecks?view=cases', '/investigations/', '/ops', '/coast.txt']) {
    const text = await (await get(path, readerFor(path))).text()
    assert.match(text, /Every Lost Ship/i)
    assert(!text.includes('https://everylostship.com'), path + ' still uses live origin')
  }
  function readerFor(path) {
    return path === '/ops' ? admin : reader
  }
  const cells = (await (await get('/api/atlas/world', reader)).json()).cells
  assert.equal(
    cells.reduce((a, c) => a + c.records, 0),
    43049,
  )
  const area = await (await get('/api/atlas?place=cocoa-beach&radiusKm=25', reader)).json()
  assert(area.totalRecords > 0 && area.questions.length)
  assert((await (await get('/api/atlas/places?q=Apia', reader)).json()).places.length)
  assert((await (await get('/api/atlas/coverage', reader)).json()).pages === 268139)
  if (library) await campaignSmoke(get, reader)
  const report = await currentReport()
  console.log(
    'Private gate, roles, assets, Google challenge, catalog, places, radius and operator data passed',
    report.release,
  )
  return report.release
}
if (process.argv[2] === 'smoke') {
  await guard()
  await smoke(undefined, true)
}
