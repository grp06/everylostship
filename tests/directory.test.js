import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'
import { attachArchive } from './archive-fixture.js'
import { readingLinks } from '../worker/source-links.js'
import data from '../public/data/library.json' with { type: 'json' }
import registers from '../research/archive/registers.json' with { type: 'json' }
import volumes from '../research/archive/volumes.json' with { type: 'json' }
import catalog from '../public/data/index.json' with { type: 'json' }

const browse = (path, env = {}, method = 'GET') =>
  worker.fetch(new Request('https://example.org/library' + path, { method }), env)

test('the library covers every pinned volume, page and register and retains catalog credits', () => {
  assert.deepEqual(data.catalog, catalog.files)
  assert.deepEqual(data.registers.map((b) => b.url.split('/').pop()).sort(), Object.keys(registers).sort())
  assert.deepEqual(
    data.returns.map((v) => String(v.year)),
    Object.keys(volumes),
  )
  for (const v of data.returns) {
    assert.equal(v.pages, volumes[v.year].pages)
    assert.equal(v.sha256, volumes[v.year].sha256)
    for (let p = 1; p <= v.pages; p++) {
      assert.deepEqual(readingLinks(v.pdf + '#page=' + p), {
        scan: v.scan.replace('{leaf}', p - 1),
        text: v.text,
      })
    }
  }
  for (const url of [...Object.values(data.studies).flat(), ...data.reports.map((r) => r.url)]) {
    const u = new URL(url)
    assert.equal(u.protocol, 'https:')
    assert(!u.username && !u.password)
    assert.doesNotMatch(url, /els_a_|staging\.|localhost|[?&](token|secret|signature|api_key)=/i)
  }
  assert.deepEqual(readingLinks('https://example.com/download/HECCR1890/1917.pdf#page=11'), {})
  assert.deepEqual(readingLinks('https://archive.org/download/HECCR1890/1917.pdf#page=0'), {})
})

test('anonymous plain HTML works with no credentials, database, guide or JavaScript', async () => {
  const r = await browse('')
  assert.equal(r.status, 200)
  assert(!r.headers.has('set-cookie'))
  assert.match(await r.text(), /\/data\/library\.json/)
  assert.equal((await browse('', {}, 'HEAD')).body, null)
  const mendi = await (await browse('?q=Mendi')).text()
  assert.match(mendi, /1917\/page\/n10\.jpg/)
  assert.match(mendi, /21285a\.pdf/)
  const year = await (await browse('?q=1917')).text()
  assert.match(year, /1917\/page\/n0\.jpg/)
  assert.match(year, /1917_djvu\.txt/)
  assert.doesNotMatch(await (await browse('?q=%3Cscript%3E')).text(), /<script>/)
})

test('read-only search uses the citation index without granting a filing handle or reading private rows', async () => {
  const env = {}
  await attachArchive(env)
  const path = '?q=Winter+Finch'
  const first = await (await browse(path, env)).text()
  assert.match(first, /1912\/page\/n4\.jpg/)
  assert.match(first, /register1912\/page\/n22\.jpg/)
  assert.match(first, /voyages_with_details\.csv/)
  assert.doesNotMatch(first, /els_a_|alreadyCited|assignment|\/guide\/|private_json/)
  const next = await (await browse(path + '&source=das&offset=1', env)).text()
  assert.match(next, /5678\.1/)
  assert.doesNotMatch(next, /1234\.1/)
  for (const suffix of ['&source=constructor', '&offset=1', '&source=das&offset=-1'])
    assert.equal((await browse(path + suffix, env)).status, 400)
  env.ASSETS.fetch = () => new Response('offline', { status: 503 })
  const fallback = await (await browse('?q=Rohilla', env)).text()
  assert.match(fallback, /did not respond/)
  assert.match(fallback, /1914\/page\/n38\.jpg/)
})
