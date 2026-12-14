import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { database } from './local.js'
import worker from '../worker/index.js'
import contacts from '../catalog/institutions.json' with { type: 'json' }
import collections from '../catalog/manifest.json' with { type: 'json' }

const slug = 'atlantic-conveyor-1982-a502d70b3841'
const ship = 'w:' + slug
const path = '/reports/' + ship

function setup(t) {
  const env = { DB: database(), CATALOG: database() }
  t.after(() => {
    env.DB.db.close()
    env.CATALOG.db.close()
  })
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const insert = env.CATALOG.db.prepare('INSERT INTO wrecks VALUES(?,?,?,?,?,?,?)')
  insert.run(
    slug,
    'ATLANTIC CONVEYOR',
    1982,
    'South Atlantic',
    'roll on-roll off',
    'atlantic conveyor',
    JSON.stringify({ sources: [{ id: 'ukho', date: '1982-05-29', name: 'ATLANTIC CONVEYOR' }] }),
  )
  const get = (route, method = 'GET') =>
    worker.fetch(new Request('https://everylostship.com' + route, { method }), env)
  function add(id, region, share) {
    const db = env.DB.db
    const at = Date.UTC(2026, 11, 14) + Number(id[0])
    db.prepare('INSERT INTO people(id,secret,alias,created) VALUES(?,?,?,?)').run(
      id,
      'secret' + id,
      'Petrel ' + id[0],
      at,
    )
    db.prepare('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?)').run(id, 'token' + id, id, '', ship, at, at, 0, 1)
    db.prepare('INSERT INTO preferences VALUES(?,?,?,?)').run(id, share, 'manual', null)
    db.prepare(
      'INSERT INTO work(id,run,person,mission,role,assigned,finished,verdict,excerpt,reasoning,caveat,page) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    ).run(
      id,
      id,
      id,
      ship + ':manual',
      'manual',
      at,
      at,
      'lead',
      'Private excerpt',
      'Private reasoning',
      'Private alternative',
      'Private page',
    )
    db.prepare(
      'INSERT INTO evidence(id,ship,field,val,value_key,record,archive,state,fingerprint) VALUES (?,?,?,?,?,?,?,?,?)',
    ).run(
      id,
      ship,
      'answer',
      'cargo & trade ' + id[0],
      'cargo trade ' + id[0],
      'https://www.thegazette.co.uk/notice/' + id[0],
      'The Gazette',
      'text matched',
      id,
    )
    db.prepare('INSERT INTO submission(id,kind,name,region) VALUES (?,?,?,?)').run(
      id,
      'clue',
      'Ship & Co',
      region,
    )
  }
  return { get, add, db: env.DB.db }
}

test('each collection has a correction route and a factual, unsent report', async (t) => {
  const { get } = setup(t)
  assert.deepEqual(Object.keys(collections).sort(), Object.keys(contacts).sort())
  const directory = await (await get('/institutions')).text()
  for (const item of Object.values(contacts)) {
    assert(item.url.startsWith('https://'))
    assert(directory.includes(item.url))
  }
  assert(!/mailto:|<form|<script src/.test(directory))
  assert(directory.includes('/findings.atom?region=south-atlantic'))
  assert((await (await get('/wrecks/' + slug)).text()).includes(path))
  assert((await (await get('/case/loss-19831121')).text()).includes('/reports/loss-19831121'))
  const html = await get(path)
  assert.equal(html.headers.get('cache-control'), 'private, no-store')
  const body = await html.text()
  assert(body.includes('noindex,follow'))
  for (const phrase of [
    '0350Z on 28 May',
    '29 May 1982',
    'paragraph 13',
    'UK Hydrographic Office',
    'Nothing has been sent',
    path + '.txt',
    '/report-print.css',
  ])
    assert(body.includes(phrase))
  assert(!/mailto:|<form|<script/.test(body))
  const file = await get(path.replace(':', '%3A') + '.txt')
  assert.match(file.headers.get('content-disposition'), /^attachment; filename=.*\.txt"/)
  assert.equal(file.headers.get('cache-control'), 'no-store')
  const text = await file.text()
  for (const phrase of [
    'Unsent draft',
    '0350Z on 28 May',
    '1982.pdf#page=38',
    'inquiry-report.pdf',
    'admiralty.co.uk/contact-us',
    'Open Government Licence',
  ])
    assert(text.includes(phrase))
  assert.equal(await (await get(path + '.txt', 'HEAD')).text(), '')
  assert.equal((await get('/reports/nonexistent')).status, 404)
  assert.equal((await get('/reports/w:%2E%2E%2Fpeople')).status, 404)
  const timber = await (await get('/reports/loss-19831121.txt')).text()
  assert(
    timber.includes('Dai Lung') && timber.includes('UK Hydrographic Office') && timber.includes('All Hands'),
  )
  assert(!(await (await get('/reports/riviera.txt')).text()).includes('admiralty.co.uk/contact-us'))
})

test('reports and filtered Atom entries expose only currently public source matches', async (t) => {
  const { get, add, db } = setup(t)
  const atom = '/findings.atom'
  const receipt = '1'.repeat(32)
  add(receipt, 'South Atlantic', 1)
  add('2'.repeat(32), 'Ireland', 1)
  add('3'.repeat(32), 'South Atlantic', 0)
  const response = await get(atom)
  assert.equal(response.headers.get('content-type'), 'application/atom+xml; charset=utf-8')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const body = await response.text()
  assert.equal(body.match(/<entry>/g).length, 2)
  assert(
    body.includes('Ship &amp; Co') &&
      body.includes('cargo &amp; trade 1') &&
      body.includes('/finding/' + receipt),
  )
  assert(body.indexOf('Petrel 2') < body.indexOf('Petrel 1'))
  const region = await (await get(atom + '?region=south-atlantic')).text()
  assert(region.includes('Petrel 1') && !region.includes('Petrel 2'))
  assert.equal(await (await get(atom + '?region=South%20Atlantic')).text(), region)
  for (const route of [path, path + '.txt', atom]) {
    const text = await (await get(route)).text()
    assert(text.includes('Petrel 1'))
    assert(!/Private|secret|token|Petrel 3|trade 3/.test(text))
  }
  db.prepare('UPDATE evidence SET withdrawn=1 WHERE id=?').run(receipt)
  for (const route of [path, path + '.txt', atom]) {
    assert(!(await (await get(route)).text()).includes('Petrel 1'))
  }
  assert(!(await (await get(atom + '?region=south-atlantic')).text()).includes('<entry>'))
  for (const query of ['?region=xyz', '?region=', '?region=ireland&region=france'])
    assert.equal((await get(atom + query)).status, 400)
  assert.equal(await (await get(atom, 'HEAD')).text(), '')
})
