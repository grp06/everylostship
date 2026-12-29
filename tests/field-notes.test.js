import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDocument } from 'htmlparser2'
import worker from '../worker/index.js'
import { notes } from '../worker/discovery/field-notes.js'

test('Field notes have stable links, distinct source hosts, locators and an open question', () => {
  assert.ok(notes.length > 0)
  assert.equal(new Set(notes.map((n) => n.slug)).size, notes.length)
  for (const note of notes) {
    assert.deepEqual(Object.keys(note).sort(), [
      'date',
      'finding',
      'limit',
      'name',
      'place',
      'question',
      'slug',
      'sources',
      'topic',
    ])
    assert.match(note.slug, /^[a-z0-9-]+-\d{4}$/)
    assert.match(note.question, /\?$/)
    assert.ok(note.finding && note.limit && note.name && note.place && note.date)
    assert.equal(note.sources.length, 2)
    const hosts = note.sources.map((s) => {
      assert.deepEqual(Object.keys(s).sort(), ['locator', 'title', 'url'])
      const u = new URL(s.url)
      assert.equal(u.protocol, 'https:')
      assert.ok(!u.username && !u.password && s.locator && s.title)
      return u.hostname.replace(/^www\./, '')
    })
    assert.notEqual(hosts[0], hosts[1])
  }
})

test('Editorial page serves both sources without JavaScript, cookies or private storage', async () => {
  const page = (method = 'GET', extra = '') =>
    worker.fetch(
      new Request('https://everylostship.com/field-notes' + extra, {
        method,
        headers: { cookie: 'test=private-sentinel' },
      }),
      {},
    )
  const r = await page('GET', '?handle=private-sentinel')
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(r.headers.get('set-cookie'), null)
  const html = await r.text()
  assert.equal(html, await (await page()).text())
  assert.doesNotMatch(html, /private-sentinel|els_a_|private_json|coast_notes/)
  function* elements(n) {
    if (n.name) yield n
    for (const child of n.children || []) yield* elements(child)
  }
  const articles = [...elements(parseDocument(html))].filter((e) => e.name === 'article')
  assert.deepEqual(
    articles.map((a) => a.attribs.id),
    notes.map((n) => n.slug),
  )
  for (const [i, a] of articles.entries()) {
    const hrefs = [...elements(a)].filter((e) => e.name === 'a').map((e) => e.attribs.href)
    assert.deepEqual(hrefs, ['#' + notes[i].slug, ...notes[i].sources.map((s) => s.url)])
  }
  assert.equal((await page('HEAD')).body, null)
})
