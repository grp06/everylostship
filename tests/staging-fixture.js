import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { database } from './local.js'
import { digest } from '../worker/index.js'
export const host = 'everylostship-staging.gpickett00.workers.dev'
export const origin = 'https://' + host
export function fixture(withCatalog = false) {
  const DB = database(),
    CATALOG = database()
  DB.db.exec(readFileSync('worker/ops.sql', 'utf8'))
  if (withCatalog) {
    for (const [alias, file] of [
      ['packed', 'edition'],
      ['mapping', 'Atlas'],
      ['world', 'World'],
    ])
      CATALOG.db.prepare('ATTACH DATABASE ? AS ' + alias).run('file:' + file + '.sqlite?mode=ro')
    CATALOG.db.exec(
      'CREATE TABLE world_totals AS SELECT CAST((y+360)/20 AS INTEGER)*5-90 south,CAST((x+720)/20 AS INTEGER)*5-180 west,count(*) records FROM atlas GROUP BY 1,2',
    )
  }
  return {
    DB,
    CATALOG,
    STAGING_HOST: host,
    AUTH_MODE: 'google',
    GOOGLE_CLIENT_ID: '131268047113-to29hn2hm0snlmmtpj7amvtmrg4sptfk.apps.googleusercontent.com',
    STAGE_KEY: randomBytes(32).toString('hex'),
    OPS_KEY: randomBytes(32).toString('hex'),
    ADMIN_EMAIL: 'admin@example.test',
    ACCESS_EMAILS: 'guest@example.test',
    WORLD_TOTALS: '1',
    PACKED: '1',
    WORLD_INDEX: '1',
    RELEASE: randomBytes(8).toString('hex'),
    ASSETS: { fetch: () => new Response('static asset') },
  }
}
export function request(path, headers = {}, body) {
  const data = body && JSON.stringify(body)
  return new Request(origin + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      ...(data
        ? { origin, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(data)) }
        : {}),
      ...headers,
    },
    body: data,
  })
}
export async function seed(env, index, role = 'reader') {
  const db = env.DB.db
  const id = randomBytes(16).toString('hex'),
    token = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO people (id,secret,alias,created) VALUES (?,?,?,?)').run(
    id,
    id,
    'Test reader ' + index,
    Date.now(),
  )
  db.prepare('INSERT INTO google_accounts VALUES (?,?)').run(id, id)
  db.prepare('INSERT INTO web_sessions VALUES (?,?,?)').run(await digest(token), id, Date.now() + 1000000)
  db.prepare('INSERT INTO ops_roles VALUES (?,?,?)').run(
    await digest(token),
    role,
    await digest(env.ADMIN_EMAIL + '|' + env.ACCESS_EMAILS),
  )
  return { cookie: '__Host-els-session=' + token }
}
