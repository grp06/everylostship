import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { inventory, lookup } from '../research/archive/lookup.js'
import { search } from '../research/archive/search.js'
import volumes from '../research/archive/volumes.json' with { type: 'json' }
import original from '../research/trial-volumes.json' with { type: 'json' }

const data = [{ year: '1915', pages: [
  { rows: [], alternate: ['LUSITANIA', '30396'] },
  { rows: [['LUSITANIA', '1834']], alternate: ['LUSITANIA'] }
] }]

test('keep namesakes, deduplicate OCR and never join unpositioned numbers to a name', () => {
  const { hits, coverage } = search(data, { name: 'Lusitania' })
  assert.deepEqual(hits.map(h => [h.page, h.match]), [[2, 'exact'], [1, 'alternate OCR']])
  assert.equal(coverage[0].searchable, 2)
  assert.equal(search(data, { number: '30396' }).hits[0].page, 1)
  assert.deepEqual(search(data, { name: 'Lusitania', number: '30396' }).hits, [])
})

test('a continuous series retains the original scan identities', () => {
  assert.equal(Object.keys(volumes).length, 111)
  for (let year = 1890; year <= 2000; year++) {
    const { pages, sha256, ocr } = volumes[year]
    assert.ok(pages > 0)
    assert.equal(ocr.length, 2)
    for (const hash of [sha256, ...ocr]) assert.match(hash, /^[a-f0-9]{64}$/)
    if (original[year]) assert.deepEqual({ pages, sha256 }, original[year])
  }
})

test('cross-reference by edition, departure, notes and event without conflating them', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`
    CREATE TABLE documents(id INTEGER PRIMARY KEY,source,start,end,label,url,detail);
    CREATE TABLE mentions(id,year);
    CREATE VIRTUAL TABLE words USING fts5(text,content='');
    INSERT INTO documents VALUES
      (1,'das',1628,1628,'Sample','voyages','{}'),
      (2,'wa',1629,1629,'Sample','museum','{}'),
      (3,'register',1914,1915,'Shipping 1914-15','scan','{"item":"example","leaf":0}'),
      (4,'das',1666,1666,'Sample','voyages','{}');
    INSERT INTO mentions VALUES(1,1629);
    INSERT INTO words(rowid,text) SELECT id,'Sample' FROM documents;
  `)
  const library = { db, data, hasRegister: true }
  const find = args => lookup(library, { name: 'Sample', ...args }).results
  const [voyage, museum] = find({ year: 1629 })
  assert.equal(voyage.hits[0].year, 1628)
  assert.match(voyage.hits[0].yearMatch, /notes/)
  assert.equal(museum.hits[0].year, 1629)
  assert.equal(find({ year: '1915' })[0].hits[0].leaf, 0)
  assert.equal(find({ limit: '1', source: 'das' })[0].nextOffset, 1)
  assert.equal(find({ limit: '1', source: 'das', offset: 1 })[0].hits[0].year, 1666)
  assert.deepEqual(find({ name: 'Sample" OR "Other' }), [])
  assert.throws(() => find({ limit: '0' }))
  assert.throws(() => find({ source: 'anything' }))
  assert.throws(() => find({ year: '19xx' }))
  assert.equal(inventory(library).register.leaves, 1)
  assert.throws(() => lookup({ ...library, hasRegister: false }, { source: 'register', name: 'Sample' }))
})

test('agent citation search separates catalog, voyage, incident and publication dates', async () => {
  const {candidates} = await import('../worker/archive.js')
  const entry = {das:[[1628,'1234.1',[1629],'29-10-1628']],wa:[[1629,'sample','1629-06-04']],
    returns:[[1629,4,'index'],[1629,4,'line']],register:[[0,[1,100]]]}
  const sources = {reports:[['TEST SHIP',1629,'https://www.gov.uk/maib-reports/example','2000-01-01','1629-06-05']],
    editions:[['book',1628,1629,'book transcript.txt']]}
  const {hits} = candidates(entry,sources,'TEST SHIP',1629)
  assert.equal(hits.length,5)
  assert.equal(hits[0].match,'line')
  assert.equal(hits[1].locator,'1629-06-05 occurrence, published 2000-01-01')
  assert.match(hits[2].locator,/29-10-1628/)
  assert.equal(hits[2].match,'year in notes only')
  assert.match(hits[3].url,/book%20transcript.txt/)
  assert.equal(hits[4].locator,'Catalog date 1629-06-04')
  assert(!candidates(entry,sources,'TEST SHIP',1627).hits.length)
  assert.equal(candidates(entry,sources,'TEST SHIP',1629,'wa',1).hits.length,0)
})

test('an invalid departure in a historical voyage stays unknown', async () => {
 const {candidates}=await import('../worker/archive.js')
 const entry={das:[[null,'4306.6',[],'15-11-1977']]}
 const sources={reports:[]}
 assert.match(candidates(entry,sources,'JONGE SAMUEL').hits[0].locator,/departure unknown/)
 assert.equal(candidates(entry,sources,'JONGE SAMUEL',1977).hits.length,0)
})
