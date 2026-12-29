import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import library from '../public/data/library.json' with { type: 'json' }
import { linker } from '../research/transcription/link.mjs'

function fixture(t, year = 1906, change = '') {
  const dir = mkdtempSync(join(tmpdir(), 'transcription-link-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const index = join(dir, 'index.sqlite')
  const db = new DatabaseSync(index)
  const volume = library.returns.find((r) => r.year === year)
  const ukho = library.catalog.find((r) => r.id === 'ukho')
  db.exec(readFileSync('research/documents/schema.sql', 'utf8'))
  db.exec(`INSERT INTO collection VALUES('returns','{}'),('ukho','{}');
    INSERT INTO document VALUES('return-${year}','returns','Returns','${volume.pdf}','annual_return'),
      ('catalog-ukho','ukho','UKHO','local','dataset');
    INSERT INTO edition VALUES('r','return-${year}','1',NULL,NULL,'${volume.sha256}',NULL),
      ('u','catalog-ukho','1',NULL,NULL,'${ukho.sha256}',NULL);
    INSERT INTO leaf VALUES('r',14,'pdf','p14'),('r',15,'pdf','p15'),('r',6,'pdf','p6');
    ${change}`)
  db.close()
  const link = linker(index)
  t.after(link.close)
  return link
}

const unlinked = { state: 'unlinked' }
const ambiguous = { state: 'ambiguous' }
const conflict = { state: 'conflict' }

test('only a unique catalog name on the physical page links, even with multiple citations', (t) => {
  const { lookup } = fixture(t, 1906, `
    INSERT INTO subject(id,slug,kind,name,year,mapped) VALUES
      (1,'first','catalog','S.S. Astér II',1906,0),(2,'second','catalog','Aster II',1906,1),
      (3,'other','catalog','Aster II',1905,0),(4,'study','study','Aster II',1906,0),
      (5,'third','catalog','Aster-II',1906,0),(6,'only-name','catalog','Alba',1906,0);
    INSERT INTO citation VALUES
      (1,'r',14,'ocr_candidate','',NULL),(1,'r',14,'study_citation','',NULL),
      (2,'r',15,'ocr_candidate','',NULL),(3,'r',14,'ocr_candidate','',NULL),
      (4,'r',14,'study_topic','',NULL),(5,'r',15,'ocr_candidate','',NULL),
      (6,'r',14,'register_candidate','',NULL);`)
  const find = (page, name) => lookup(1906, page, name, 'gross', '320')
  assert.deepEqual(find(14, 'ASTER II'), { state: 'linked', slug: 'first' })
  assert.deepEqual(find(14, 'SS Aster II'), { state: 'linked', slug: 'first' })
  assert.deepEqual(find(14, 'HMS Aster II'), conflict)
  assert.deepEqual(find(14, 'Aster II?'), unlinked)
  assert.deepEqual(find(15, 'Aster II'), ambiguous)
  assert.deepEqual(find(14, 'Aster'), unlinked)
  assert.deepEqual(find(14, 'Alba'), unlinked)
  assert.deepEqual(find(14, 'Aster III'), unlinked)
  assert.deepEqual(find(14, 'Aster II'), { state: 'linked', slug: 'first' })
})

test('a page match cannot override a same-unit disagreement or transfer to another page', (t) => {
  // The existing public history for this slug records 35 net tons on page 6.
  const slug = 'arthur-1903-86e4d8c6f21f'
  const { lookup } = fixture(t, 1903, `
    INSERT INTO subject(id,slug,kind,name,year,mapped) VALUES(1,'${slug}','catalog','ARTHUR',1903,1);
    INSERT INTO citation VALUES(1,'r',6,'ocr_candidate','',NULL),(1,'u',NULL,'catalog','row-1',NULL);`)
  assert.deepEqual(lookup(1903, 6, 'Arthur', 'net', '35'), { state: 'linked', slug })
  assert.deepEqual(lookup(1903, 6, 'Arthur', 'net', '36'), conflict)
  assert.deepEqual(lookup(1903, 6, 'Arthur', 'gross', '70'), { state: 'linked', slug })
  assert.deepEqual(lookup(1903, 14, 'Arthur', 'net', '35'), unlinked)
})

test('without a page lead require exact name, pinned catalog citation, year and typed tons', (t) => {
  const slug = 'glengairn-1901-e69afcf1ff05'
  const subject = `INSERT INTO subject(id,slug,kind,name,year,mapped)
    VALUES(1,'${slug}','catalog','GLENGAIRN',1901,1);`
  const { lookup } = fixture(t, 1901, subject + "INSERT INTO citation VALUES(1,'u',NULL,'catalog','row-1',NULL);")
  assert.deepEqual(lookup(1901, 14, 'Glengairn', 'net', '64'), { state: 'linked', slug })
  assert.deepEqual(lookup(1901, 14, 'Glengairn', 'net', '65'), conflict)
  assert.deepEqual(lookup(1901, 14, 'Glengairn', 'gross', '64'), unlinked)
  assert.deepEqual(lookup(1901, 14, 'SS Glengairn', 'net', '64'), unlinked)
  assert.deepEqual(lookup(1902, 14, 'Glengairn', 'net', '64'), unlinked)
  assert.deepEqual(fixture(t, 1901, subject).lookup(1901, 14, 'Glengairn', 'net', '64'), unlinked)
})

test('a fallback cannot break a namesake tie or use an outdated catalog edition', (t) => {
  const slug = 'al-fares-1970-f95ef38e7400'
  const rows = `INSERT INTO subject(id,slug,kind,name,year,mapped) VALUES(1,'${slug}','catalog','AL FARES',1970,1);
    INSERT INTO citation VALUES(1,'u',NULL,'catalog','row-1',NULL);`
  const find = (change) => fixture(t, 1970, rows + change).lookup(1970, 14, 'Al Fares', 'gross', '291')
  assert.deepEqual(find(''), { state: 'linked', slug })
  assert.deepEqual(find("UPDATE edition SET digest='stale' WHERE id='u'"), unlinked)
  assert.deepEqual(find(`INSERT INTO subject(id,slug,kind,name,year,mapped)
    VALUES(2,'namesake','catalog','Al Fares',1970,0)`), ambiguous)
})

test('reject malformed readings, uncertain names, stale scans and non-PDF leaves', (t) => {
  const rows = `INSERT INTO subject(id,slug,kind,name,year,status,mapped) VALUES
    (1,'first','catalog','Aster',1906,NULL,0),(2,'second','catalog','Star',1906,'uncertain name',0);
    INSERT INTO citation VALUES(1,'r',14,'ocr_candidate','',NULL),(2,'r',14,'ocr_candidate','',NULL);`
  const { lookup } = fixture(t, 1906, rows)
  for (const value of ['0', '01', '12345678', '12.5', 1, null])
    assert.deepEqual(lookup(1906, 14, 'Aster', 'net', value), unlinked)
  for (const page of [0, 14.1, '14', 61]) assert.deepEqual(lookup(1906, page, 'Aster', 'net', '1'), unlinked)
  assert.deepEqual(lookup(1906, 14, 'Aster', 'tons', '1'), unlinked)
  assert.deepEqual(lookup(1906, 14, 'Star', 'net', '1'), unlinked)
  for (const sql of ["UPDATE edition SET digest='stale'", "UPDATE document SET original='other' WHERE id='return-1906'",
    "UPDATE leaf SET system='ia-leaf'"]) {
    assert.deepEqual(fixture(t, 1906, rows + sql).lookup(1906, 14, 'Aster', 'net', '1'), unlinked)
  }
})

test('read-only open never creates a missing input', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'transcription-missing-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const missing = join(dir, 'absent.sqlite')
  assert.throws(() => linker(missing), { code: 'ERR_SQLITE_ERROR' })
  assert.throws(() => readFileSync(missing), { code: 'ENOENT' })
})
