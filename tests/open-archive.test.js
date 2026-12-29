import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gzipSync } from 'node:zlib'
import index from '../public/data/index.json' with { type: 'json' }
import { notes } from '../worker/discovery/field-notes.js'
import { records } from '../worker/discovery/records.js'
import { projectDates, projectFeed } from '../open/archive/build.mjs'
import { validateDates } from '../open/archive/dates.mjs'
import { columns } from '../open/archive/catalog.mjs'
import { convert } from '../open/archive/convert.mjs'
import { diff } from '../open/archive/diff.mjs'
import { json, sha256 } from '../open/archive/files.mjs'
import { inspect } from '../open/archive/verify.mjs'

const mirren = 'saint-mirren-1917-c21655170585'
const claim = (slug, value, status = 'checked', sources = ['list']) => ({
  id: sha256(JSON.stringify([slug, 'cause', value])), slug, field: 'cause', value, status, sources,
})
const list = claim(mirren, 'gunfire')
const both = claim(mirren, 'gunfire', 'corroborated', ['check', 'list'])
const project = (...claims) => projectFeed({ schema: 1, claims })

test('only fixed citations and consented families determine support, including date and cause conflicts', () => {
  const date = claim('dulwich-1917-05e277115263', 'mine', 'disputed')
  const cause = claim('lady-salisbury-1915-83d0d6f47a43', 'torpedo', 'disputed')
  const result = project(both, date, cause)
  assert.deepEqual(project(date, cause, both), result)
  assert.deepEqual(project().sources, [])
  assert.equal(project(list).sources[0].locator, '1917-05 · SAINT MIRREN · 1956 gross tons')
  assert.equal(project(claim(mirren, 'gunfire', 'checked', ['check'])).sources[0].family, 'patrol-diary')
  assert.deepEqual(Object.keys(result.sources[0]), ['slug', 'key', 'url', 'locator', 'family'])
  for (const c of [date, cause, both]) assert.throws(() => project({ ...c, status: 'checked' }), /Status/)
})

test('bad shapes, inactive readings, leaks and ambiguous source sets fail closed', () => {
  for (const feed of [null, [], { schema: 2, claims: [] }, { schema: 1, claims: [], receipt: '' }])
    assert.throws(() => projectFeed(feed))
  assert.throws(() => json(Buffer.from('{"private":"do not print"'), 'feed'), /^Error: Invalid JSON in feed$/)
  assert.throws(() => json('{"schema":1,"schem\\u0061":1}', 'feed'), /Invalid JSON/)
  assert.throws(() => project(list, list))
  for (const c of [
    null, { ...list, summary: 'private' }, { ...list, id: 'f'.repeat(64) }, { ...list, field: 'other' },
    { ...list, status: 'disputed' }, { ...list, status: 'corroborated' }, { ...list, sources: [] },
    { ...both, sources: ['list', 'check'] }, { ...list, sources: ['list', 'list'] },
    { ...list, sources: ['search'] }, { ...list, sources: [{}] }, claim('missing', 'mine'),
    claim(mirren, 'toString'), claim(mirren, 'mine'), claim(mirren, 'mine', 'checked', ['check']),
    claim('folia-1917-9665eb00096c', 'torpedo', 'checked', ['check']),
  ]) assert.throws(() => project(c))
})

function temp(t) {
  const dir = mkdtempSync(join(import.meta.dirname, '.open-archive-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// Seven one-row catalogs keep the normal test suite independent of the full rebuild.
async function fixture(root, claims = [both], dates) {
  const path = name => join(root, name)
  mkdirSync(path('catalog'), { recursive: true })
  rmSync(path('manifest.json'), { force: true })
  copyFileSync('public/data/README.txt', path('catalog/README.txt'))
  const catalog = structuredClone(index)
  for (const item of catalog.files) {
    const row = [mirren, 'Saint, "Mirren"', item.id === 'wiki' ? '' : '1917',
      item.id === 'wiki' ? '1916-12-31' : '1917-05', '', '', '', '', '', item.name, item.source,
      '', 'Adapted by Every Lost Ship. ' + item.attribution, item.license, item.licenseUrl]
    const csv = row.map(v => '"' + v.replaceAll('"', '""') + '"').join(',')
    const bytes = gzipSync(columns.join(',') + '\r\n' + csv + '\r\n')
    Object.assign(item, { rows: 1, sha256: sha256(bytes), bytes: bytes.length })
    writeFileSync(path('catalog/' + item.id + '.csv.gz'), bytes)
  }
  writeFileSync(path('catalog/index.json'), JSON.stringify(catalog))
  const data = { ...project(...claims), notes: notes.slice(0, 1), discoveries: records.slice(0, 1) }
  if (dates) data.dates = dates
  for (const [name, rows] of Object.entries(data))
    writeFileSync(path(name + '.jsonl'), rows.map(row => JSON.stringify(row) + '\n').join(''))
  const { manifest } = await inspect(root, { building: true })
  writeFileSync(path('manifest.json'), JSON.stringify(manifest))
  return manifest
}

test('closed file list, checksums, row counts, evidence and paths are verified before publication', async t => {
  const dir = temp(t), root = join(dir, 'snapshot'), dest = join(dir, 'export')
  const manifest = await fixture(root)
  const paths = manifest.files.map(f => f.path)
  assert.deepEqual(paths, paths.toSorted())
  assert.equal(paths.length, 13)
  await assert.rejects(convert(root, join(root, 'nested', 'export')), /outside/)
  assert(!existsSync(join(root, 'nested')))
  writeFileSync(join(root, 'extra'), '')
  await assert.rejects(inspect(root), /entries/)
  rmSync(join(root, 'extra'))
  manifest.files.at(-1).rows++
  writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest))
  await assert.rejects(convert(root, dest), /Manifest mismatch/)
  assert(!existsSync(dest))
  writeFileSync(join(root, 'sources.jsonl'), '')
  await assert.rejects(inspect(root), /Missing source/)
  await fixture(root)
  const wiki = join(root, 'catalog/wiki.csv.gz')
  writeFileSync(wiki, 'changed')
  await assert.rejects(inspect(root), /checksum/)
  rmSync(wiki)
  symlinkSync('fr.csv.gz', wiki)
  await assert.rejects(inspect(root), /regular file/)
})

test('portable SQLite and CSV preserve duplicate slugs, escaped names, attribution and linked evidence', async t => {
  const dir = temp(t), root = join(dir, 'snapshot'), dest = join(dir, 'export')
  await fixture(root)
  assert.equal(await convert(root, dest), 7)
  await assert.rejects(convert(root, dest), /empty output/)
  const db = new DatabaseSync(join(dest, 'everylostship.sqlite'), { readOnly: true })
  t.after(() => db.close())
  assert.equal(db.prepare('SELECT count(*) n FROM catalog WHERE slug=?').get(mirren).n, 7)
  assert.equal(db.prepare('SELECT name FROM catalog LIMIT 1').get().name, 'Saint, "Mirren"')
  assert.equal(db.prepare('SELECT count(*) n FROM claim_sources JOIN sources USING(slug,key)').get().n, 2)
  assert.equal(db.prepare('SELECT count(*) n FROM links WHERE kind=?').get('note').n, notes[0].sources.length)
  assert.equal(db.prepare('SELECT edition FROM collections WHERE id=?').get('fr').edition, index.files[0].edition)
  assert.equal(db.prepare('SELECT answer FROM discoveries').get().answer, records[0].answer)
  for (const column of ['name COLLATE NOCASE', 'slug'])
    assert.match(db.prepare('EXPLAIN QUERY PLAN SELECT * FROM catalog WHERE ' + column + '=?').get('').detail, /INDEX catalog_/)
  assert.match(readFileSync(join(dest, 'catalog.csv'), 'utf8'), /"Saint, ""Mirren"""/)
  assert.match(readFileSync(join(dest, 'metadata.csv'), 'utf8'), /CC BY-SA/)
})

test('diff reports lost support and complete removals without guessing reasons', async t => {
  const dir = temp(t), before = join(dir, 'before'), after = join(dir, 'after')
  await fixture(before)
  await fixture(after, [list])
  const change = await diff(before, after)
  assert.deepEqual(change.claims.changed, [list.id])
  assert.deepEqual(change.sources.removed, [mirren + '/check'])
  await fixture(after, [])
  assert.deepEqual((await diff(before, after)).claims.removed, [list.id])
})

const nps = { url: 'https://www.nps.gov/articles/edmund-fitzgerald.htm', family: 'www.nps.gov' }
const noaa = { url: 'https://www.noaa.gov/', family: 'noaa.gov' }
function day(value, sources = [nps], status = 'checked', field = 'sinking.date', slug = mirren) {
  return { id: sha256(JSON.stringify([slug, field, value])), slug, field, value, status, sources }
}
const ordered = (...rows) => rows.sort((a, b) => a.id < b.id ? -1 : 1)
const checked = day('1917-05-01')
const supported = day(checked.value, [noaa, nps], 'corroborated')
const disputed = ordered(day(checked.value, [nps], 'disputed'), day('1917-05-02', [noaa], 'disputed'))
const projectDays = dates => projectDates({ schema: 1, dates })

test('date feed enforces a closed schema, calendar, identity, ordering and one vote per event per family', () => {
  for (const feed of [null, [], { schema: 1, claims: [] }, { schema: 2, dates: [] },
    { schema: 1, dates: null }, { schema: 1, dates: [], receipt: 'private' }])
    assert.throws(() => projectDates(feed))
  const events = ordered(...['sinking', 'collision', 'abandonment', 'fire', 'grounding']
    .map(event => day('2000-02-29', [nps], 'checked', event + '.date')))
  for (const rows of [[], [checked], [supported], disputed, events, [day('1500-01-01')], [day('2099-12-31')]])
    assert.deepEqual(projectDays(rows), rows)
  for (const value of ['1499-12-31', '2100-01-01', '1900-02-29', '1917-04-31', '1917-00-01',
    '1917-13-01', '1917-5-01', '1917-05', '1917-05-01T00:00Z', '1917-05-01 ', null, ['1917-05-01']])
    assert.throws(() => projectDays([day(value)]))
  for (const row of [null, { ...checked, private: 1 }, { ...checked, id: checked.id.toUpperCase() },
    day(checked.value, [nps], 'checked', 'launch.date'), { ...checked, status: 'corroborated' },
    { ...checked, status: 'disputed' }, { ...supported, status: 'checked' }, { ...checked, sources: [] },
    day(checked.value, [nps, noaa], 'corroborated'), day(checked.value, [nps, nps])])
    assert.throws(() => projectDays([row]))
  for (const source of [null, '', { ...nps, locator: 'private' }, { ...nps, family: noaa.family },
    { ...nps, family: '' }, { ...nps, url: '' }, { ...nps, url: nps.url + '?secret=1' },
    { ...nps, url: 'http://www.nps.gov/' }, { ...nps, url: 'https://www.nps.gov@invalid.local/' }])
    assert.throws(() => projectDays([day(checked.value, [source])]))
  for (const rows of [[checked, checked], disputed.toReversed(), disputed.map(r => ({ ...r, status: 'checked' })),
    disputed.map(r => ({ ...r, sources: [noaa] }))]) assert.throws(() => projectDays(rows))
  const alias = { ...noaa, url: 'https://oceanservice.noaa.gov/' }
  assert.throws(() => validateDates([day(checked.value, [alias, noaa])], () => noaa.family))
})

test('optional date files verify in isolation and diff independently of cause claims', async t => {
  const dir = temp(t), old = join(dir, 'old'), root = join(dir, 'next')
  await fixture(old)
  const manifest = await fixture(root, [both], [supported])
  assert.equal(manifest.files.length, 14)
  const archive = join(dir, 'standalone')
  cpSync('open/archive', archive, { recursive: true })
  const result = spawnSync(process.execPath, [join(archive, 'verify.mjs'), root], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const change = await diff(old, root)
  assert.deepEqual(change.files.added, ['dates.jsonl'])
  assert.deepEqual(change.dates.added, [checked.id])
  assert.deepEqual(change.claims.changed, [])
  const after = join(dir, 'after')
  await fixture(after, [both], [checked])
  assert.deepEqual((await diff(root, after)).dates.changed, [checked.id])
  await fixture(after, [both], [])
  assert.deepEqual((await diff(root, after)).dates.removed, [checked.id])
  assert.deepEqual((await inspect(after)).dates, [])
  await fixture(after, [], [day('1916-01-01')])
  assert.equal((await inspect(after)).dates[0].value, '1916-01-01')
  const file = join(root, 'dates.jsonl')
  for (const row of [day('1918-05-01'), day(checked.value, [nps], 'checked', 'fire.date', 'unknown')]) {
    writeFileSync(file, JSON.stringify(row) + '\n')
    await assert.rejects(inspect(root), /catalog/)
  }
  writeFileSync(file, JSON.stringify({ ...checked, receipt: 'private' }) + '\n')
  await assert.rejects(inspect(root), /Invalid date/)
  writeFileSync(file, JSON.stringify(checked) + '\n')
  await assert.rejects(inspect(root), /Manifest mismatch/)
  rmSync(file)
  await assert.rejects(inspect(root), /Manifest mismatch/)
})

test('Parquet retains typed date and citation tables, including empty releases', async t => {
  const python = (...args) => spawnSync('python3', ['-B', ...args], { encoding: 'utf8' })
  const probe = python('-c', 'import pyarrow.parquet')
  if (probe.error?.code === 'ENOENT' || probe.stderr?.includes("No module named 'pyarrow'"))
    return t.skip('Optional PyArrow unavailable')
  assert.equal(probe.status, 0, probe.stderr)
  const dir = temp(t)
  for (const rows of [[], [supported]]) {
    const root = join(dir, 'snapshot' + rows.length), out = join(dir, 'out' + rows.length)
    await fixture(root, [], rows)
    await convert(root, out)
    const result = python('open/archive/parquet.py', out)
    assert.equal(result.status, 0, result.stderr)
    const read = python('-c', `
import json, pathlib, sys, pyarrow.parquet as pq
folder = pathlib.Path(sys.argv[1]) / 'parquet'
dates, sources = [pq.read_table(folder / (n + '.parquet')) for n in ['dates', 'date_sources']]
assert dates.column_names == ['id','slug','field','value','status','sources']
assert sources.column_names == ['id','url','family']
print(json.dumps([dates.to_pylist(), sources.to_pylist()]))
`, out)
    assert.equal(read.status, 0, read.stderr)
    const [facts, citations] = JSON.parse(read.stdout)
    assert.deepEqual(facts.map(r => ({ ...r, sources: JSON.parse(r.sources) })), rows)
    assert.deepEqual(citations, rows.flatMap(r => r.sources.map(s => ({ id: r.id, ...s }))))
  }
})

test('date tables keep exact citations, disputes and empty feeds in CSV and SQLite', async t => {
  const dir = temp(t)
  for (const [key, rows] of Object.entries({ legacy: undefined, empty: [], dispute: disputed, agreement: [supported] })) {
    const root = join(dir, key), out = join(dir, key + '-tables')
    await fixture(root, [], rows)
    await convert(root, out)
    const db = new DatabaseSync(join(out, 'everylostship.sqlite'), { readOnly: true })
    t.after(() => db.close())
    assert.equal(existsSync(join(out, 'dates.csv')), !!rows)
    assert.equal(existsSync(join(out, 'date_sources.csv')), !!rows)
    if (!rows) continue
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(db.prepare('SELECT count(*) n FROM claims').get().n, 0)
    const facts = db.prepare('SELECT * FROM dates ORDER BY id').all()
    assert.deepEqual(facts.map(r => ({ ...r, sources: JSON.parse(r.sources) })), rows)
    const citations = db.prepare('SELECT id,url,family FROM dates JOIN date_sources USING(id) ORDER BY id,url').all()
    const expected = rows.flatMap(row => row.sources.map(s => ({ id: row.id, ...s })))
    assert.deepEqual(citations.map(r => ({ ...r })), expected)
    assert.equal(readFileSync(join(out, 'date_sources.csv'), 'utf8'),
      'id,url,family\r\n' + expected.map(r => [r.id, r.url, r.family].join(',') + '\r\n').join(''))
  }
})
