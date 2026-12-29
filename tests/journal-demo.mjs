// Loopback only. Synthetic observations, disposable Google sessions, no external requests.
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { fixture, seed } from './staging-fixture.js'
import { documents, area, initial, recovery, link } from './coast-flow.js'
import app from '../worker/index.js'

const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.txt': 'text/plain',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.gz': 'application/gzip',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
}
import { chartBuilder } from '../ops/charts.mjs'
import { grid } from '../public/atlas/coast.js'
let buildChart
const assets = {
  async fetch(url) {
    const name = new URL(url).pathname
    const chart = name.match(/^\/atlas\/charts\/(\d+)\.gz$/)
    if (chart && Number(chart[1]) < grid * grid) {
      buildChart ??= chartBuilder()
      return new Response(buildChart(Number(chart[1])),{headers:{'content-type':'application/gzip'}})
    }
    const type = types[extname(name)]
    if (!type || name.includes('..') || !/^\/[a-zA-Z0-9_./-]+$/.test(name))
      return new Response(null, { status: 404 })
    try {
      const bytes = readFileSync('public' + name)
      return new Response(bytes, { headers: { 'content-type': type } })
    } catch {
      return new Response(null, { status: 404 })
    }
  },
}
export async function demo(port = 0, documentIndex) {
  const { DB, CATALOG } = fixture(true)
  const env = {
    DB,
    CATALOG,
    DOCUMENT_INDEX: documentIndex,
    PACKED: '1',
    WORLD_INDEX: '1',
    AUTH_MODE: 'google',
    GOOGLE_CLIENT_ID: 'local.apps.googleusercontent.com',
    ASSETS: assets,
  }
  const { db } = DB
  const alice = await seed({ DB }, 1),
    bob = await seed({ DB }, 2)
  db.exec(`UPDATE people SET alias='Demo reader' WHERE alias='Test reader 1';
 UPDATE people SET alias='Petrel 27' WHERE alias='Test reader 2';
 UPDATE web_sessions SET expires=(unixepoch()+86400)*1000;`)
  const demoSession = db
    .prepare("SELECT w.* FROM web_sessions w JOIN people p ON w.person=p.id WHERE p.alias='Demo reader'")
    .get()
  const sessionName = '__Host-els-session'
  const previewName = '__Host-els-logbook-demo'
  const controller = new AbortController()
  let replays = 0
  const network = globalThis.fetch
  globalThis.fetch = async (input) => {
    const url = String(input.url || input)
    if (documents.has(url)) {
      const body = documents.get(url)
      return body instanceof Response ? body.clone() : new Response(body)
    }
    throw Error('This preview is offline')
  }
  let origin
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin)
      if (
        url.origin !== origin ||
        req.headers.host !== url.host ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        throw Error()
      if (req.method === 'GET' && (url.pathname === '/preview' || url.pathname === '/replay')) {
        // Protect other apps' localhost cookies. This session exists only in the test database.
        db.prepare('INSERT OR IGNORE INTO web_sessions VALUES (?,?,?)').run(
          demoSession.proof,
          demoSession.person,
          demoSession.expires,
        )
        const viewer = url.pathname === '/replay' ? await replay() : alice
        res.writeHead(302, {
          'set-cookie':
            viewer.cookie.replace(sessionName, previewName) + '; Path=/; HttpOnly; SameSite=Strict; Secure',
          Location: '/atlas.html#logbook',
          'cache-control': 'no-store',
        })
        return res.end()
      }
      const parts = []
      for await (const chunk of req) parts.push(chunk)
      const session = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(previewName + '='))
      const response = await app.fetch(
        new Request(url, {
          method: req.method,
          headers: { ...req.headers, cookie: session?.replace(previewName, sessionName) || '' },
          body: parts.length ? Buffer.concat(parts) : undefined,
        }),
        env,
      )
      const headers = Object.fromEntries(response.headers)
      if (headers['set-cookie'])
        headers['set-cookie'] = headers['set-cookie'].replace(sessionName, previewName)
      res.writeHead(response.status, headers)
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch {
      res.writeHead(400)
      res.end()
    }
  })
  await new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok))
  origin = 'http://localhost:' + server.address().port
  async function send(path, headers, body = {}, expected = 200) {
    const req = new Request(origin + '/api/' + path, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
    const r = await app.fetch(req, env)
    const data = await r.json()
    assert.equal(r.status, expected, path + ' ' + (data.error || 'unexpected response'))
    return data
  }
  // A second, disposable account lets someone try a full trip without an external agent.
  // Each change goes through the real Worker. Never write to a user's saved research.
  async function replay() {
    const index = 2 + ++replays
    const viewer = await seed({ DB }, index)
    db.prepare("UPDATE people SET alias='Demo replay' WHERE alias=?").run('Test reader ' + index)
    const trip = await send(
      'coast/start',
      viewer,
      { ...area, scope: { lat: 28.32, lon: -80.56, radiusKm: 25 } },
      201,
    )
    const auth = { authorization: 'Bearer ' + trip.key }
    async function sail() {
      const tick = () => wait(6500, null, { signal: controller.signal })
      await tick()
      const { assignment } = await send('next', auth)
      await tick()
      const receipt = await send('notes', auth, {
        ...recovery,
        assignment,
        reasoning: 'This is a simulated source. Compare this date with an independent record.',
      })
      await tick()
      await send('report', auth, receipt.reportBody)
    }
    sail().catch(() => {
      if (
        !controller.signal.aborted &&
        !db.prepare('SELECT stopped FROM runs WHERE id=?').get(trip.id)?.stopped
      )
        console.warn('The local replay was interrupted.')
    })
    return viewer
  }
  const start = async (who, opts = {}) => {
    const t = await send(
      'coast/start',
      who,
      { ...area, scope: { lat: 28.32, lon: -80.56, radiusKm: 25 }, ...opts },
      201,
    )
    const auth = { authorization: 'Bearer ' + t.key }
    const { assignment } = await send('next', auth)
    return {
      trip: t,
      auth,
      save: (note) => send('notes', auth, { assignment, ...note }),
      finish: () => send('report', auth, { assignment, outcome: 'found', gap: 'outcome' }),
    }
  }
  const now = Date.now()
  const early = async (lat, lon, radiusKm, days, stage) => {
    const t = await send('coast/explore', alice, { scope: { lat, lon, radiusKm } }, 201)
    if (stage === 'assigned') await send('next', { authorization: 'Bearer ' + t.key })
    if (stage === 'stopped') await send('stop', alice, { id: t.id })
    db.prepare('UPDATE runs SET started=?,expires=? WHERE id=?').run(
      now - days * 86400000,
      days ? now - days * 86400000 + 900000 : now + 900000,
      t.id,
    )
  }
  try {
    await early(50.12, -5.53, 15, 20, 'stopped')
    await early(37.47, 25.33, 20, 8, 'expired')
    await early(-13.83, -171.76, 10, 3, 'expired')
    await early(24.57, -81.5, 25, 0, 'assigned')
    const a = await start(alice)
    const original = await a.save({
      ...initial,
      reasoning: 'The date matches the report. Look for a separate record of what happened next.',
    })
    await a.save({
      kind: 'attempt',
      outcome: 'partial',
      retry: 'not-yet-verified',
      url: initial.url,
      excerpt: 'A later account mentions a barge without enough detail to identify it.',
      page: 'Search excerpt',
      gap: 'independent',
      reasoning: 'Find the original dated notice before linking the vessel.',
    })
    await a.finish()
    await send('coast/share', alice, { id: original.id, share: true })
    const b = await start(bob, { share: true, mode: 'extend' })
    const found = await b.save(recovery)
    const comparison = await b.save(link(original.id, found.id))
    await b.finish()
    return {
      db,
      origin,
      server,
      alice,
      bob,
      send,
      original,
      comparison,
      trip: a.trip,
      close() {
        controller.abort()
        globalThis.fetch = network
        server.close()
        DB.db.close()
        CATALOG.db.close()
      },
    }
  } catch (e) {
    server.close()
    globalThis.fetch = network
    throw e
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const instance = await demo(Number(process.env.PORT) || 4286)
  console.log('Synthetic logbook preview', instance.origin + '/preview')
}
