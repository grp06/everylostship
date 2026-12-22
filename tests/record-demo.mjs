// Local replay of the public findings in the Tobago experiment. No network,
// external services, current edition writes or migration of an existing notebook.
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker, { digest } from '../worker/index.js'
import { client } from './coast-flow.js'

const filename = process.argv[2]
if (filename) assert(!existsSync(filename) && filename.endsWith('.sqlite'), 'Choose a new .sqlite file')
const name = 'ATLANTIC EMPRESS'
const itopf = 'https://www.itopf.org/in-action/case-studies/atlantic-empress-west-indies-1979'
const findings = [
  ['collision', '1979-07-19', itopf],
  ['sinking', '1979-08-02', 'https://archive.org/stream/HECCR1890/1979_djvu.txt'],
  [
    'sinking',
    '1979-08-02',
    'https://shipwrecklog.com/log/wp-content/uploads/2014/10/mobil-atlanticempress.pdf',
    1,
  ],
  [
    'sinking',
    '1979-08-03',
    'https://herrylaw.blogspot.com/2020/11/atlantic-empress-collision-with-aegean.html',
    1,
    'date_conflict',
  ],
  ['sinking', '1979-08-02', itopf, 3, 'later_observation'],
]
const DB = database(),
  CATALOG = database()
try {
  for (const file of ['fixture', 'atlas', 'world'])
    CATALOG.db.exec(readFileSync('catalog/' + file + '.sql', 'utf8'))
  CATALOG.db.exec(`INSERT INTO atlas_info VALUES(1,'{"sources":[]}')`)
  const hash = await digest(name)
  const localGuide = (key) =>
    key === 'sources'
      ? { editions: [], reports: [] }
      : { [hash.slice(2, 26)]: { name, returns: [[1979, 67, 'line']] } }
  const env = { DB, CATALOG, WORLD_INDEX: true, localGuide }
  const call = client((url, init) => worker.fetch(new Request(url, init), env))
  const notes = []
  const reasoning = 'Local example. Inspect each publisher before drawing conclusions.'
  let subject, api, firstKey
  for (const [predicate, value, url, index, qualification = 'incomplete'] of findings) {
    const key = (await call('/api/join', null, {}, 201)).key
    const trip = await call(
      '/api/coast/explore',
      key,
      { scope: { lat: 11.3, lon: -60.6, radiusKm: 25 }, share: false, mode: 'extend', minutes: 60 },
      201,
    )
    const next = () => call('/api/next', trip.key, {})
    const file = async (assignment, body) => {
      const entry = { assignment, retry: 'demo-test', reasoning, ...body }
      const receipt = await call('/api/coast/file', trip.key, entry)
      assert(receipt.finished && !receipt.posted)
      assert.deepEqual(await call('/api/coast/file', trip.key, entry), receipt)
      assert((await call('/api/coast/share', key, { id: receipt.id, share: true })).posted)
      return receipt.id
    }
    if (!subject) {
      firstKey = key
      const { assignment } = await next()
      const { hits } = await call('/api/coast/archive', trip.key, {
        assignment,
        name,
        year: 1979,
        source: 'returns',
      })
      subject = await file(assignment, { kind: 'archive', hit: hits[0].hit, gap: 'dates', handoff: 'check' })
    }
    const { assignment, record } = await next()
    assert.equal(record.counts.contributions, notes.length + 1)
    api = record.api
    notes.push(
      await file(assignment, {
        kind: 'event',
        subject,
        predicate,
        value,
        url,
        qualification,
        ...(index === undefined ? {} : { target: notes[index] }),
      }),
    )
    await call('/api/stop', key, { id: trip.id })
  }
  const result = await call(api)
  assert.equal(result.counts.contributors, 5)
  assert.equal(result.counts.disputes, 1)
  assert.equal(result.claims.find((r) => r.value === '1979-08-02').reports, 3)
  assert.match(result.claims.find((r) => r.value === '1979-08-02').explanation, /later sighting/)
  await call('/api/coast/share', firstKey, { id: subject, share: false })
  await call(api, null, undefined, 404)
  await call('/api/coast/share', firstKey, { id: subject, share: true })
  assert.deepEqual(await call(api), result)
  assert.deepEqual(DB.db.prepare('pragma foreign_key_check').all(), [])
  if (filename) DB.db.prepare('VACUUM INTO ?').run(filename)
  console.log('Five-reader replay passed. The two dates remain open for review.')
  console.log('http://localhost:4173' + result.url + '?subject=' + subject)
} finally {
  CATALOG.db.close()
  DB.db.close()
}
