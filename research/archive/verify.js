// Offline smoke checks against the complete local edition. These verify
// retrieval and citation targets, not the researchers' interpretations.
import assert from 'node:assert/strict'
import { inventory, lookup, openLibrary, sources } from './lookup.js'
import registers from './registers.json' with { type: 'json' }
import volumes from './volumes.json' with { type: 'json' }

const lib = openLibrary(process.argv[2])
const coverage = inventory(lib)
assert.equal(coverage.returns.volumes, Object.keys(volumes).length)
assert.deepEqual(coverage.register.editions.map(v => v.item).sort(), Object.keys(registers).sort())
assert.equal(coverage.collections.length, Object.keys(sources).length - 2)
const cases = []
function check(name, year, tests, limit) {
  const { results } = lookup(lib, { name, year, limit })
  for (const [source, targets] of Object.entries(tests)) {
    const hits = results.find(result => result.source === source)?.hits || []
    for (const expected of targets) {
      const hit = hits.find(row => Object.entries(expected).every(([key, value]) => row[key] === value))
      assert.ok(hit, JSON.stringify({ name, year, source, expected }))
      cases.push({ name, year, source, expected, url: hit.url })
    }
  }
}

check('Shalimar', 1890, { returns: [{ page: 7 }] })
check('Titanic', 1912, { returns: [{ page: 19 }], ns: [{ date: '1912-04-15' }], ukho: [{ date: '1912-04-15' }] })
check('Lusitania', 1915, {
  returns: [{ page: 20, match: 'alternate OCR' }, { page: 45 }],
  ie: [{ date: '1915-05-07' }], wiki: [{ date: '1915-11-17' }]
})
check('Andrea Doria', 1956, { returns: [{ page: 17 }] })
check('Albemarle', 1764, { register: [{ item: 'HECROS1764', leaf: 0 }] })
check('Olympic', 1912, { register: [{ item: 'HECROS1912ST', leaf: 749 }, { item: 'HECROS1912SV', leaf: 224 }] })
check('Batavia', 1629, { das: [{ voyage: '0372.1', year: 1628 }], wa: [{ date: '1629-06-04' }] })
check('Amsterdam', 1597, { das: [{ voyage: '0001.1', year: 1595 }] })
check('Jonge Samuel', undefined, { das: [{ voyage: '4306.6', year: null }] }, 20)
check('Herald of Free Enterprise', 1987, { returns: [{ page: 5 }], maib: [{ occurrence: '1987-03-06' }] })
check('Estonia', 1994, { returns: [{ page: 34 }], ukho: [{ date: '1994-09-28' }] })
check('Bayesian', 2024, { maib: [{ published: '2025-05-14' }, { published: '2026-11-19' }] })
check('Albemarle', 1867, { mupc: [{ Gross: 413 }] })
check('Aagot', 1907, { sa: [{ date: '1907-10-12' }] })
check('Abbé Garos', undefined, { fr: [{ label: 'ABBE GAROS' }] })
assert.equal(new Set(cases.map(c => c.source)).size, Object.keys(sources).length)
assert.equal(lookup(lib, { name: 'NonexistentVesselZzqvq' }).results.length, 0)
lib.db.close()

// Compare the bounded staging index to the full offline search on this edition.
if (process.argv.includes('--guide')) {
  const { readFileSync } = await import('node:fs')
  const { gunzipSync } = await import('node:zlib')
  const { createHash } = await import('node:crypto')
  const { candidates } = await import('../../worker/archive.js')
  const read = key => JSON.parse(gunzipSync(readFileSync('.staging/guide/' + key)))
  const metadata = read('sources')
  const ocean = createHash('sha256').update('OCEAN VENUS').digest('hex')
  const ref = read(ocean.slice(0, 2))[ocean.slice(2, 26)]
  const register = candidates(ref, metadata, 'OCEAN VENUS', 1942, 'register')
  assert.ok(register.hits.some(h => h.locator.endsWith('leaf 4') && h.match.includes('possible index')))
  assert.ok(register.hits.some(h => h.match.includes('Steamers')))
  const rohilla = createHash('sha256').update('ROHILLA').digest('hex')
  const row = read(rohilla.slice(0, 2))[rohilla.slice(2, 26)]
  assert.ok(candidates(row, metadata, 'ROHILLA', 1914, 'register').hits.some(h => h.match.includes('Sailing Vessels')))
  for (const { name, year, source, expected, url } of cases) {
    const term = name.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase()
    const hash = createHash('sha256').update(term).digest('hex')
    const entry = read(hash.slice(0, 2))[hash.slice(2, 26)]
    assert.ok(entry?.name, name)
    const { hits } = candidates(entry, metadata, term, year, source)
    const hit = hits.find(row => source === 'das' ? row.locator.includes('Voyage ' + expected.voyage + ',')
      : source === 'mupc' ? row.locator.includes(String(year)) : row.url === url)
    assert.ok(hit, JSON.stringify({ name, year, source, expected }))
    for (const key of ['occurrence', 'published', 'date']) {
      if (expected[key]) assert.ok(hit.locator.includes(expected[key]), hit.locator)
    }
    if (source === 'das' && expected.year === null) assert.match(hit.locator, /departure unknown/)
  }
}
console.log(JSON.stringify({ coverage, cases }, null, 2))
