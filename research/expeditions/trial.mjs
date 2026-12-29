// Real search, synthetic owner. No network calls to the production project.
import { mkdtempSync, rmSync, readFileSync, existsSync, openSync, writeSync, closeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { database } from '../../tests/local.js'
import { client } from '../../tests/coast-flow.js'
import worker from '../../worker/index.js'
import { openIndex } from '../documents/local.js'
import assert from 'node:assert/strict'
import { recover } from './checkpoint.mjs'
import { runExpedition } from './runner.mjs'
const { values: v } = parseArgs({
  options: {
    live: { type: 'boolean' },
    interrupt: { type: 'boolean' },
    site: { type: 'string' },
    pace: { type: 'string', default: 'intensive' },
    agents: { type: 'string', default: '1' },
    seconds: { type: 'string', default: '300' },
    model: { type: 'string' },
    turns: { type: 'string', default: '3' },
    output: { type: 'string' },
  },
})
const sites = { harbor: [27.99, -82.69], apia: [-13.83, -171.76], whitby: [54.49, -0.61] }
if (
  !Object.hasOwn(sites, v.site) ||
  !['standard', 'intensive', 'maximum'].includes(v.pace) ||
  !['agents', 'seconds', 'turns'].every((k) => Number.isSafeInteger(+v[k]) && +v[k] > 0) ||
  +v.seconds > 900 ||
  +v.agents > 3 ||
  (+v.agents > 1 && v.pace !== 'maximum')
)
  throw Error('See trial settings in README.md')
const [lat, lon] = sites[v.site]
const DB = database(),
  CATALOG = database()
for (const [file, alias] of [
  ['edition', 'catalog'],
  ['Atlas', 'mapping'],
  ['World', 'world'],
]) {
  const path = resolve(file + '.sqlite')
  if (!existsSync(path)) throw Error('Missing ' + file + '.sqlite')
  CATALOG.db.prepare('ATTACH DATABASE ? AS ' + alias).run('file:' + path + '?mode=ro')
}
CATALOG.db.exec('pragma query_only=on')
const guide = process.env.GUIDE_DIR
const env = {
  DB,
  CATALOG,
  PACKED: true,
  WORLD_INDEX: true,
  DOCUMENT_INDEX: openIndex('index.sqlite').binding,
  ...(guide ? { localGuide: async (name) => JSON.parse(gunzipSync(readFileSync(join(guide, name)))) } : {}),
}
const call = client((url, init) => worker.fetch(new Request(url, init), env))
const owner = await call('/api/join', null, {}, 201)
const grant = await call(
  '/api/coast/explore',
  owner.key,
  { scope: { lat, lon, radiusKm: 10 }, minutes: 15, share: false, pace: v.pace },
  201,
)
const start = Date.now()
const cwd = mkdtempSync(join(tmpdir(), 'expedition-trial-'))
const state = mkdtempSync(join(tmpdir(), 'expedition-state-'))
const fd = v.output ? openSync(v.output, 'wx', 0o600) : null
const summary = { saved: 0, sourced: 0, closed: 0, archiveHits: 0 }
async function post(path, body = {}) {
  let res
  try {
    res = await call('/api/' + path, grant.key, body)
  } catch (e) {
    throw Object.assign(Error('Trial request failed at ' + path), { status: e.actual })
  }
  if (path === 'notes') {
    if (res.posted) throw Error('Unexpected sharing')
    summary.saved++
    if (body.url) summary.sourced++
    if (fd !== null) {
      const { retry, assignment, ...notes } = body
      writeSync(
        fd,
        JSON.stringify({
          event: 'saved',
          sec: Math.floor((Date.now() - start) / 1000),
          notes,
          status: res.state,
        }) + '\n',
      )
    }
  }
  if (path === 'report') summary.closed++
  if (path === 'coast/archive') summary.archiveHits += res.hits.length
  return res
}
try {
  if (!v.live) {
    const task = await post('next')
    console.log(
      'Dry run. No CLI calls.',
      task.opportunity.method,
      task.opportunity.candidates.length,
      'candidates',
    )
  } else {
    const ctrl = new AbortController()
    process.once('SIGINT', () => ctrl.abort())
    const config = {
      post,
      cwd,
      model: v.model,
      agents: +v.agents,
      turns: +v.turns,
      signal: ctrl.signal,
      protocol: readFileSync('public/coast.txt', 'utf8'),
      until: Math.min(grant.expires, start + v.seconds * 1000),
    }
    if (v.interrupt) {
      // Simulate the host going away after a committed write and before
      // receiving its receipt. Never send trial traffic to the hosted atlas.
      const interrupted = Error('Simulated disconnect')
      const stopAfterSave = async (path, body) => {
        const result = await post(path, body)
        if (path === 'notes') throw interrupted
        return result
      }
      const initial = await recover(post, config, state)
      await assert.rejects(
        runExpedition({ ...config, ...initial, post: stopAfterSave }),
        (e) => e === interrupted,
      )
      const original = grant.key
      grant.key = (await call('/api/coast/reconnect', owner.key, { run: grant.id })).key
      await call('/api/next', original, {}, 401)
      const resumed = await recover(post, config, state)
      assert.equal(resumed.until, initial.until)
      assert.equal(resumed.progress.completed, 1)
      assert.equal(summary.closed, 1)
      assert.equal(summary.saved, 1)
      Object.assign(config, resumed)
    }
    const result = await runExpedition(config)
    const queue = await call('/api/logbook', owner.key, { view: 'review' })
    assert.equal(queue.counts.inbox, summary.sourced)
    assert.equal(DB.db.prepare('SELECT count(*) n FROM coast_publications').get().n, 0)
    console.log(
      result,
      { inbox: queue.counts.inbox },
      { ...summary, seconds: Math.round((Date.now() - start) / 1000) },
    )
  }
} finally {
  if (fd !== null) closeSync(fd)
  rmSync(state, { recursive: true, force: true })
  rmSync(cwd, { recursive: true, force: true })
}
