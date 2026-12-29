import assert from 'node:assert/strict'
import test from 'node:test'
import { createReadStream, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import { database } from './local.js'
import worker from '../worker/index.js'
import { tasks, isAnswer, catalogDates } from '../worker/volunteer/tasks.js'
import { events, kinds, reading } from '../public/volunteer/fields.js'
import library from '../public/data/library.json' with { type: 'json' }
import notes from '../research/volunteer/notes.json' with { type: 'json' }
import crops from '../research/volunteer/registers.json' with { type: 'json' }

test('each blind task identifies one distinct source row without carrying a predicted answer', () => {
  const ids = new Set()
  const locations = new Set()
  const extra = { ireland: ['excerpt'], register: ['page', 'image', 'volume'], returns: ['page'] }
  assert.ok(tasks.filter((t) => t.source !== 'returns').length >= 1000)
  assert.equal(catalogDates.size, tasks.filter((t) => t.source === 'returns').length)
  for (const [slug, entry] of Object.entries(notes)) {
    assert.ok(catalogDates.has('day-' + slug))
    assert.ok(entry.note && entry.label)
    assert.equal(new URL(entry.url).protocol, 'https:')
  }
  assert.deepEqual(new Set(tasks.map((t) => t.kind)), new Set(Object.keys(kinds)))
  for (const t of tasks) {
    const { id, slug, source, kind, year, row, page, vessel } = t
    assert.ok(Object.hasOwn(extra, source))
    assert.deepEqual(
      Object.keys(t).sort(),
      ['id', 'slug', 'vessel', 'source', 'kind', 'year', 'row', ...extra[source]].sort(),
      id,
    )
    assert.match(slug, /^[a-z0-9-]+$/)
    assert.equal(id, { ireland: 'event-', register: 'reg-', returns: 'day-' }[source] + slug)
    assert.ok(vessel.trim() && Number.isInteger(year) && Number.isInteger(row) && row > 0, id)
    assert.ok(!ids.has(id), id)
    ids.add(id)
    // The marker on a cropped image uses a different scale from the original leaf.
    let location
    if (source === 'register') {
      const book = library.registers.find((v) => v.url === 'https://archive.org/details/' + t.volume)
      assert.equal(book.license, 'https://creativecommons.org/licenses/by-sa/4.0/')
      assert.equal(year, book.years.at(-1))
      const [leaf, field, , , baseline] = crops.rows[slug]
      assert.deepEqual([page, kind], [leaf, field])
      assert.match(crops.sha256[leaf], /^[a-f0-9]{64}$/)
      assert.ok(row < 1000 && ['tons', 'year', 'number'].includes(kind))
      assert.equal(t.image, '/volunteer/registers/' + id + '.webp')
      const bytes = readFileSync('public' + t.image)
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
      assert.equal(bytes.readUInt32LE(4), bytes.length - 8)
      location = [source, t.volume, leaf, baseline]
    } else if (source === 'returns') {
      const volume = library.returns.find((v) => v.year === year)
      assert.equal(kind, 'day')
      assert.ok(volume && Number.isInteger(page) && page > 0 && page <= volume.pages && row < 1000, id)
      assert.equal(volume.scan, 'https://archive.org/download/HECCR1890/' + year + '/page/n{leaf}.jpg')
      location = [source, year, page, row]
    } else {
      assert.equal(kind, 'event')
      assert.ok(t.excerpt.trim(), id)
      assert.doesNotMatch(
        t.excerpt,
        /[<>@°]|https?:|\b(?:UKHO|GPS|latitude|longitude|W\d{4,})\b|\d+\.\d{3,}/i,
      )
      location = [source, row]
    }
    const key = location.join('/')
    assert.ok(!locations.has(key), key)
    locations.add(key)
  }
})

test('all ship links exist in public downloads and Irish excerpts point to the credited record', async () => {
  const missing = new Set(tasks.map((t) => t.slug))
  const accounts = tasks.filter((t) => t.source === 'ireland')
  const irish = new Map(accounts.map((t) => [t.row, t]))
  assert.equal(new Set(accounts.map((t) => t.excerpt)).size, accounts.length)
  // Read the published, position-free files without installing a private index.
  for (const collection of library.catalog) {
    const csv = createReadStream('public' + collection.url).pipe(createGunzip())
    let row = -1
    for await (const line of createInterface({ input: csv, crlfDelay: Infinity })) {
      row++
      const id = line.slice(0, line.indexOf(','))
      missing.delete(id)
      const date = catalogDates.get('day-' + id)
      if (date) assert.ok(line.includes(',' + date.slice(0, 4) + ',' + date + ','), id)
      if (collection.id !== 'ie' || !irish.has(row)) continue
      const { slug, vessel, year } = irish.get(row)
      assert.ok(line.startsWith([slug, vessel, year, ''].join(',')), slug)
      assert.ok(
        line.includes(collection.source) && line.includes('https://creativecommons.org/licenses/by/4.0/'),
      )
      irish.delete(row)
    }
  }
  assert.deepEqual([...irish.keys()], [])
  assert.deepEqual([...missing], [])
})

test('answers preserve uncertainty, reject impossible dates and validate each field separately', () => {
  const checks = {
    day: [
      ['02-29', '12-31', 'qualified', 'blank'],
      ['2-9', '00-30', '04-31', '02-30', '12-00', '13-01'],
    ],
    year: [
      ['1883', '1906'],
      ['1599', '1907', '06'],
    ],
    tons: [
      ['9', '1000'],
      ['0', '01', '9.0', '120 t'],
    ],
    number: [['12345'], ['-123', '12', '1e6', '12345678']],
    event: [Object.keys(events), ['__proto__', 'toString', '1890', 'A free-text note']],
  }
  for (const [kind, [valid, invalid]] of Object.entries(checks)) {
    const task = { kind, year: 1906 }
    for (const value of [...valid, 'unclear']) {
      assert.ok(isAnswer(task, value))
      assert.ok(reading(kind, value).trim())
    }
    for (const value of [...invalid, '', null, 1890, ['unclear']]) assert.ok(!isAnswer(task, value))
  }
  assert.ok(!isAnswer({ kind: 'unknown' }, 'unclear'))
  assert.equal(reading('day', '03-06'), '6 March')
  assert.notEqual(reading('day', 'qualified'), reading('day', 'blank'))
  assert.equal(reading('event', 'fire'), events.fire)
})

test('volunteer routes use the local migration and scope archive images to the static reading room', async (t) => {
  const DB = database()
  t.after(() => DB.db.close())
  const ASSETS = {
    fetch(url, init) {
      const { pathname, search } = new URL(url)
      assert.equal(search, '')
      assert.deepEqual([...new Headers(init.headers).keys()], ['accept'])
      return new Response(pathname, { headers: { 'set-cookie': 'discard=1' } })
    },
  }
  const get = (path, method = 'GET') =>
    worker.fetch(
      new Request('https://everylostship.com' + path, {
        method,
        headers: { cookie: 'private=1', authorization: 'Bearer ignored' },
      }),
      { DB, ASSETS },
    )
  for (const path of ['/volunteer', '/volunteer/?task=example', '/volunteer/index.html']) {
    const res = await get(path)
    assert.equal(res.status, 200)
    assert.equal(await res.text(), '/volunteer/index.html')
    assert.equal(res.headers.get('set-cookie'), null)
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
    const policy = res.headers.get('content-security-policy')
    assert.match(policy, /default-src 'self';/)
    assert.match(policy, /img-src 'self' https:\/\/archive\.org https:\/\/\*\.archive\.org(?:;|$)/)
  }
  assert.equal((await get('/volunteer/', 'HEAD')).body, null)
  assert.doesNotMatch((await get('/community.html')).headers.get('content-security-policy'), /archive\.org/)
  const progress = await get('/api/volunteer/progress')
  assert.equal(progress.status, 200)
  assert.equal((await progress.json()).open, tasks.length)
})
