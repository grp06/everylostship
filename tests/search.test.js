import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { database } from './local.js'
import { block, fold, record, search } from '../worker/library.js'
import worker from '../worker/index.js'

// Build an actual edition. No network requests, raw publisher files or live database.
function edition(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ship-search-'))
  const db = new DatabaseSync(join(dir, 'catalog.sqlite'))
  db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const add = db.prepare('INSERT INTO wrecks VALUES(?,?,?,?,?,?,?)')
  const put = (slug, name, detail = {}) =>
    add.run(
      slug,
      name,
      1958,
      'Great Lakes',
      'Liner',
      fold(name),
      JSON.stringify({ sources: [{ id: 'test' }], ...detail }),
    )
  for (let i = 0; i < 119; i++) put('long-' + i, 'Victoria Castle')
  for (let i = 0; i < 30; i++) put('short-' + i, 'Victoria')
  put('second', 'Lady Victoria Victoria')
  put('third', 'Lady Victoria Bella')
  put('story', 'SS Victoria', { aliases: ['Victoria', 'Vicki', 'Victoria II'] })
  put('old', 'Ship One', { redirect: 'main', sources: [] })
  put('main', 'Ship One', {
    grouped: true,
    sources: [
      { id: 'ukho', date: '1958-01-01' },
      { id: 'wiki', date: '1958-01-01', cause: 'collision', link: 'https://en.wikipedia.org/' },
    ],
  })
  const total = db.prepare('SELECT count(*) AS count FROM wrecks').get().count - 1
  db.close()
  writeFileSync(join(dir, 'counts.json'), JSON.stringify({ total, redirects: 1, regions: {} }))
  execFileSync('python3', ['-B', 'catalog/pack.py', dir])
  const env = { DB: database(), CATALOG: database(), PACKED: true }
  env.CATALOG.db.prepare('ATTACH DATABASE ? AS catalog').run(join(dir, 'edition.sqlite'))
  t.after(() => {
    env.CATALOG.db.close()
    env.DB.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return env
}

test('names, aliases and surnames survive the same combinations of filters', async (t) => {
  const packed = edition(t)
  const local = { DB: database(), CATALOG: database() }
  local.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  for (const env of [packed, local]) {
    for (const query of [
      'Fitzgerald',
      'Fitzgerald+1975',
      'Fitzgerald&region=great-lakes',
      'Fitzgerald+1975&region=great-lakes',
    ]) {
      const reply = await worker.fetch(new Request('https://everylostship.com/api/wrecks?q=' + query), env)
      assert.equal(reply.status, 200)
      assert.equal((await reply.json()).items[0].slug, 'edmund-fitzgerald-1975')
    }
    const alias = await search(env, { q: 'Staténdam', year: 1918, region: 'Ireland' })
    assert.equal(alias.items[0].slug, 'ss-justicia-1918')
    assert.equal((await search(env, { q: 'Fitzgerald', year: 1974 })).items.length, 0)
  }
})

test('exact names and histories first, with no skipped or repeated matches on cursor boundaries', async (t) => {
  const env = edition(t)
  for (const q of ['Vic', 'Victoria']) {
    let after = ''
    const slugs = []
    do {
      const page = await search(env, { q, year: 1958, region: 'Great Lakes', limit: 30, after })
      if (page.after) assert.equal(page.items.length, 30)
      slugs.push(...page.items.map((row) => row.slug))
      after = page.after
    } while (after && slugs.length <= 152)
    assert.equal(slugs[0], 'story')
    assert(slugs.slice(1, 31).every((slug) => slug.startsWith('short-')))
    assert.equal(slugs.length, 152)
    assert.equal(new Set(slugs).size, 152)
    assert.deepEqual(slugs.slice(-2), ['second', 'third'])
  }
  const related = await search(env, { q: 'Victoria II' })
  assert.equal(related.items[0].slug, 'story')
  assert.equal((await search(env, { q: 'Vicki' })).items[0].slug, 'story')
})

test('redirects keep their old URLs out of search, comparisons and assignment pools', async (t) => {
  const env = edition(t)
  const r = await search(env, { q: 'Ship One' })
  assert.deepEqual(
    r.items.map((x) => x.slug),
    ['main'],
  )
  assert.equal(r.items[0].records, 2)
  assert.equal(JSON.parse((await record(env, 'old')).detail).redirect, 'main')
  assert.equal(JSON.parse((await record(env, 'main')).detail).comparison, true)
  for (const area of ['Great Lakes', 'any']) {
    const pool = await block(env, 'pool|' + area)
    assert(pool.includes('main'))
    assert(!pool.includes('old') && !pool.includes('story'))
    assert.equal(pool.length, new Set(pool).size)
  }
})
