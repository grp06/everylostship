import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { campaignIndex } from './campaign-index.js'
import { pageHint } from '../worker/campaign-returns.js'
import { loadBrief, issueSummary } from '../worker/campaign-brief.js'
import { printedDay, agree } from '../research/campaign/returns.mjs'
import data from '../worker/campaign-returns.json' with { type: 'json' }
import { environment, cohort } from './campaign-kit.js'
import { returnSets } from '../research/campaign/return-sets.mjs'

test('one pinned document and one row for every lookup, no wrong ship, volume or edition fallback', async (t) => {
  const db = campaignIndex()
  t.after(() => db.db.close())
  const ctx = { env: { DOCUMENT_INDEX: db.binding }, check: assert.ok }
  const sets = returnSets(db.db)
  const made = new Map()
  const counts = { located: 0, day: 0, table: 0, tons: 0, broad: 0, comparison: 0, different: 0 }
  for (const [id, table] of Object.entries(sets)) {
    for (const { key, edition, original, number, name } of table) {
      if (!Object.hasOwn(data, key)) continue
      const b = await loadBrief(ctx, key)
      const hint = b.archiveHint
      assert(hint, key)
      assert.equal(hint.edition, edition)
      assert.match(hint.attribution, /Register Foundation/)
      assert.equal(hint.collection, 'https://archive.org/details/HECCR1890')
      assert.match(hint.rights, /before reuse/)
      assert.equal(hint.vessel, name)
      assert.equal(hint.pdf, original + '#page=' + number)
      assert.equal(hint.physicalPage, number)
      assert(hint.fromTopPercent > 0 && hint.fromTopPercent < 100)
      assert.equal(hint.support, 0)
      const row = [edition, number, hint.fromTopPercent, name].join(':')
      assert.ok(!made.has(row), row)
      made.set(row, id)
      if (id === 'hold') {
        counts.located++
        if (hint.printedMonthDay) counts.day++
        if (hint.tableHeading) counts.table++
        if (hint.grossTons) counts.tons++
        if (hint.broadWording) counts.broad++
        if (hint.dayCheck) counts.comparison++
        if (hint.dayCheck === 'different month or day') counts.different++
      }
    }
  }
  assert.equal(made.size, Object.keys(data).length)
  assert.equal(made.size, 444)
  assert.deepEqual(counts, {
    located: 222,
    day: 85,
    table: 162,
    tons: 12,
    broad: 1,
    comparison: 83,
    different: 27,
  })
  const b = await loadBrief(ctx, cohort.development[0])
  for (const j of [
    { ambiguous: true },
    { uncertain: true },
    { slug: 'other' },
    { vessel: b.vessel + ' II' },
    { year: 1915 },
    ...[
      { edition: 'x' },
      { basis: 'list' },
      { page: 'https://example.org' },
      { number: 1 },
      { collection: 'catalog' },
    ].map((delta) => ({ existing: b.existing.map((x) => ({ ...x, ...delta })) })),
  ])
    assert.equal(pageHint({ ...b, ...j }), undefined)
})

test('a printed column gives a discrepancy and search terms only. No vote, progress, point or blind leak', async (t) => {
  const { brief, start, awards, verify } = await environment(t)
  const key = 'gap-sebago-1906-0c0099b9a97f'
  const before = await brief(key)
  const hint = before.brief.archiveHint
  assert.equal(hint.dayCheck, undefined)
  assert.equal(hint.printedMonthDay, undefined)
  assert.equal(hint.tableHeading, 'Wrecked')
  const different = 'gap-ira-d-sturgis-1906-31b230c56088'
  const a = await start('alpha', { key: different })
  const c = await brief(different)
  assert.deepEqual(a.plan.anchor.archiveHint, c.brief.archiveHint)
  assert.equal(c.brief.archiveHint.printedMonthDay, '02-14')
  assert.equal(c.brief.catalogDate, '1906-02-15')
  assert.equal(c.brief.archiveHint.dayCheck, 'different month or day')
  assert.match(c.next, /both dates/)
  assert.ok(a.plan.how.some((x) => x.includes('MM-DD')))
  assert.deepEqual(c.fields, [])
  assert.deepEqual(c.events, [])
  assert.equal(c.revision, 0)
  assert.equal(c.checked, 0)
  assert.equal(c.disputed, false)
  assert.deepEqual(awards(), [])
  const b = await start('beta', { key: different, blind: true })
  assert.doesNotMatch(
    JSON.stringify(b.plan),
    /archiveHint|both dates|#page=|02-1[45]|machine readings|returns-1/,
  )
  const reading = { field: 'abandonment.date', value: '1906-02-14', n: 1, votes: 1 }
  const result = issueSummary(c.brief, [reading], [])
  assert.equal(result.fields[0].state, 'one reading')
  assert.equal(result.disputed, false)
  assert.deepEqual(
    result.precautions.map((x) => x.type),
    ['printed day check', 'date check'],
  )
  verify()
})

test('row reader abstains on damaged dates, conflicting headers and displaced names', () => {
  for (const [s, expected] of [
    ['12th Sep.', '09-12'],
    ['23rd Dec', '12-23'],
    ['31st April', null],
    ['31st Sept', null],
    ['11st July', null],
    ['Sept 22nd', null],
    ['2nd Sept?', null],
    ['1st Jau.', null],
    ['24th Feb or earlier', null],
    ['22nd Sep-24th', null],
    ['about 2nd Oct', null],
    ['5th Oct 1910', null],
  ])
    assert.equal(printedDay(s) ?? null, expected, s)
  const found = {
    status: 'named',
    row: 120,
    nameStart: 201,
    column: 800,
    day: '09-03',
    heading: 'Collision',
    area: ['country', 'Ireland'],
    tons: 326,
  }
  for (const mismatch of [{ row: 174 }, { nameStart: 160 }, { column: 720 }])
    assert.equal(agree(found, { ...found, ...mismatch }).status, 'offset')
  const r = agree(found, {
    ...found,
    day: '09-04',
    heading: 'Wrecked',
    area: ['country', 'Denmark'],
    tons: 327,
  })
  assert.equal(r.status, 'locator')
  for (const label of ['section', 'day', 'area', 'tons']) assert.equal(r[label], null)
  assert.doesNotMatch(readFileSync('worker/campaign-returns.json', 'utf8'), /http|[°′″]|\\[ntr]|@/)
})

test('edition drift is explicit for a direct assignment and never retargets the original', async (t) => {
  const { start, call, begin, env, rows, owner } = await environment(t)
  const key = 'gap-ira-d-sturgis-1906-31b230c56088'
  const a = await start('alpha', { key })
  const before = rows('select edition,snapshot from campaign_cases')
  const other = await begin(await owner('delta'), { key })
  const { DOCUMENT_INDEX: index } = env
  env.DOCUMENT_INDEX = {
    prepare: (q) =>
      q.includes('SELECT o.key,s.name,s.slug,s.year,s.craft FROM subject s')
        ? {
            bind: () => ({
              all: () => ({ results: [{ slug: 'other', year: 1906, name: 'Ira D Sturgis' }] }),
            }),
          }
        : index.prepare(q),
  }
  const rec = await call('campaign/brief?key=' + key)
  assert.equal(rec.brief.ambiguous, true)
  const blocked = await call('next', other.headers, {}, 409)
  assert.match(JSON.stringify(blocked), /edition changed/)
  assert.deepEqual(rows('select edition,snapshot from campaign_cases'), before)
  assert.equal((await a.next()).assignment, a.plan.assignment)
  env.DOCUMENT_INDEX = index
  assert.ok((await other.next()).assignment)
})
