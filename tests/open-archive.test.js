import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gzipSync } from 'node:zlib'
import index from '../public/data/index.json' with { type: 'json' }
import { notes } from '../worker/discovery/field-notes.js'
import { records } from '../worker/discovery/records.js'
import { projectFeed } from '../open/archive/build.mjs'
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
async function fixture(root, claims = [both]) {
  const path = name => join(root, name)
  mkdirSync(path('catalog'), { recursive: true })
  rmSync(path('manifest.json'), { force: true })
  copyFileSync('public/data/README.txt', path('catalog/README.txt'))
  const catalog = structuredClone(index)
  for (const item of catalog.files) {
    const row = [mirren, 'Saint, "Mirren"', '1917', '1917-05', '', '', '', '', '', item.name, item.source,
      '', 'Adapted by Every Lost Ship. ' + item.attribution, item.license, item.licenseUrl]
    const csv = row.map(v => '"' + v.replaceAll('"', '""') + '"').join(',')
    const bytes = gzipSync(columns.join(',') + '\r\n' + csv + '\r\n')
    Object.assign(item, { rows: 1, sha256: sha256(bytes), bytes: bytes.length })
    writeFileSync(path('catalog/' + item.id + '.csv.gz'), bytes)
  }
  writeFileSync(path('catalog/index.json'), JSON.stringify(catalog))
  const data = { ...project(...claims), notes: notes.slice(0, 1), discoveries: records.slice(0, 1) }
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
