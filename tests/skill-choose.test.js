import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { browse, choose, ChoiceError } from '../skills/every-lost-ship/scripts/choose.mjs'
import worker from '../worker/index.js'
import { fixture, request } from './staging-fixture.js'

function setup(t) {
  const env = fixture()
  t.after(() => {
    env.DB.db.close()
    env.CATALOG.db.close()
  })
  env.PACKED = false
  for (const name of ['fixture', 'world', 'atlas']) {
    env.CATALOG.db.exec(readFileSync('catalog/' + name + '.sql', 'utf8'))
  }
  async function api(path, body, key) {
    const res = await worker.fetch(request(path, key ? { authorization: 'Bearer ' + key } : {}, body), env)
    const value = await res.json()
    assert(res.ok, path + ' ' + (value.error || res.status))
    return value
  }
  const get = (path) => api(path)
  return { env, api, get }
}

test('guest choices never silently broaden scope, change visibility, or send credentials', async () => {
  const never = () => assert.fail('Unexpected network request')
  assert.deepEqual(await choose([], never), {})
  assert.deepEqual(await choose(['--share'], never), { target: 'impact', share: true })
  const target = 'ship/heathfield-1910-e840d1e83880/length'
  assert.deepEqual(await choose(['--target', target], never), { target })
  for (const args of [
    ['--ship', 'rms-titanic-1912', '--region', 'Ireland'],
    ['--share', '--target', target],
    ['--check'],
    ['--target', 'impact'],
    ['--target', 'ship/../../other'],
    ['--ship', 'a'.repeat(32)],
    ['--place', '28.325,-80.607'],
    ['--region', 'els_d_' + '1'.repeat(64)],
    ['--place', 'Cocoa Beach', '--place', 'Cork'],
    ['--ship', ''],
  ])
    await assert.rejects(choose(args, never), ChoiceError)
})

test('find distinguishes ships from story-only cases and regional selection avoids local repeats', async (t) => {
  const { get, env } = setup(t)
  const catalog = JSON.parse(readFileSync('catalog/regions.json', 'utf8'))
  assert.deepEqual((await browse(['regions'], get)).regions, catalog.map((r) => r[1]).sort())
  const found = await browse(['find', 'Justicia (1918)'], get)
  const { slug, target } = found.items[0]
  assert.equal(slug, 'ss-justicia-1918')
  assert.deepEqual(await choose(['--ship', slug], get), { target })
  const story = (await browse(['find', 'Albert Soper'], get)).items[0]
  assert.equal(story.page, '/case/soper')
  assert.equal(story.target, undefined)
  const region = ['--region', 'North Atlantic']
  const leads = await browse(['leads', ...region], get)
  const { target: first } = await choose(region, get)
  assert(leads.items.some((item) => item.target === first))
  const { target: next } = await choose(region, get, [{ task: first }])
  assert.notEqual(next, first)
  assert(leads.items.some((item) => item.target === next))
  const ireland = await choose(['--region', 'Ireland'], get)
  const { task } = await get('/api/donate/preview?target=' + ireland.target)
  assert.equal(task.id, ireland.target)
  assert(task.context.includes('Ireland'))
  assert.equal(env.DB.db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
})

test('ambiguous or partial place names cannot start work in an unintended town', async (t) => {
  const { get, env } = setup(t)
  env.CATALOG.db.exec(`
    INSERT INTO atlas_info VALUES(1,'{"sources":[]}');
    INSERT INTO gazetteer VALUES
      ('gn-4151441','Cocoa Beach','US','FL','city',28.32,-80.61,11595),
      ('gn-1','Portland','US','ME','city',43.65,-70.25,1),
      ('gn-2','Portland','US','OR','city',45.52,-122.67,1),
      ('gn-3','Cork','IE','M','city',51.9,-8.5,1);
    INSERT INTO gazetteer_terms VALUES('cocoa beach','gn-4151441'),('portland','gn-1'),('portland','gn-2'),('cork','gn-3')`)
  const { items } = await browse(['place', 'Portland'], get)
  assert.equal(items.length, 2)
  assert(!items.some((p) => 'lat' in p || 'lon' in p))
  await assert.rejects(choose(['--place', 'Portland'], get), ChoiceError)
  await assert.rejects(choose(['--place', 'Cocoa'], get), ChoiceError)
  assert.deepEqual(await choose(['--place', 'Portland, ME'], get), { target: 'place/gn-1' })
  assert.deepEqual(await choose(['--place', 'Portland, Maine'], get), { target: 'place/gn-1' })
  assert.deepEqual(await browse(['place', 'Cork, Ireland'], get), await browse(['place', 'Cork, IE'], get))
  await assert.rejects(choose(['--place', 'Cork, Canada'], get), ChoiceError)
  await assert.rejects(choose(['--place', 'Cork, '], get), ChoiceError)
  const local = await choose(['--place', 'Cocoa Beach'], get)
  assert.deepEqual(await choose(['--place', 'Cocoa Beach, Florida'], get), local)
  assert.equal((await get('/api/donate/preview?target=' + local.target)).task.name, 'Cocoa Beach, Florida')
  const repeated = await choose(['--place', 'Cocoa Beach'], get, [{ task: local.target }])
  assert.notEqual(repeated.target, local.target)
})

test('blind checks require an available second account, exclude personal work and respect withdrawal', async (t) => {
  const { get, api } = setup(t)
  const slug = 'saint-mirren-1917-c21655170585'
  const flags = ['--share', '--check']
  await assert.rejects(choose(flags, get), ChoiceError)
  const selection = await choose(['--share', '--ship', slug], get)
  const first = await api('/api/donate/start', selection)
  const file = ({ key, task }, reading) =>
    api(
      '/api/donate/file',
      {
        outcome: 'lead',
        summary: 'The patrol diary reports 39 shells. This is an isolated test report.',
        locator: 'Test only',
        url: task.source,
        reading,
        share: true,
      },
      key,
    )
  const initial = await file(first, { day: '1917-05-26', method: 'gunfire' })
  const check = await choose(flags, get)
  assert.deepEqual(check, { target: 'impact/' + slug, share: true })
  assert.deepEqual(await choose([...flags, '--ship', slug], get), check)
  await assert.rejects(choose(flags, get, [{ slug }]), ChoiceError)
  const grant = await api('/api/donate/start', check)
  assert.equal(grant.task.id, 'impact/' + slug + '/check')
  await file(grant, { method: 'gunfire' })
  await assert.rejects(choose(flags, get), ChoiceError)
  await api('/api/impact/withdraw', { id: initial.receipt.split('/').at(-1), claimCode: initial.claimCode })
  await assert.rejects(choose(flags, get), ChoiceError)
})

test('second-source selection skips search-only leads and prefers filling a cause missing from the catalog', async () => {
  const candidate = { available: true, search: false, day: '1917-11-01', sources: [{}] }
  const get = async (path) => ({
    pages: 2,
    ships: path.endsWith('page=1')
      ? [{ ...candidate, search: true, slug: 'search-only' }]
      : [
          { ...candidate, known: { method: 'Mine' }, slug: 'known' },
          { ...candidate, known: { method: null }, slug: 'missing' },
        ],
  })
  assert.deepEqual(await choose(['--share', '--check'], get), { target: 'impact/missing', share: true })
})

test('a returning donor can reach a fresh ship beyond the first 160 assignments', async () => {
  const receipts = Array.from({ length: 160 }, (_, i) => ({ slug: 'seen-' + i }))
  const get = async (path) => {
    const q = new URLSearchParams(path.split('?')[1])
    if (q.get('filter') !== 'open') return { pages: 1, ships: [] }
    const page = Number(q.get('page'))
    const rows = page === 9 ? [{ slug: 'new' }] : receipts.slice((page - 1) * 20, page * 20)
    return { pages: 9, ships: rows.map((row) => ({ ...row, available: true })) }
  }
  assert.deepEqual(await choose(['--share'], get, receipts), { target: 'impact/new', share: true })
})
