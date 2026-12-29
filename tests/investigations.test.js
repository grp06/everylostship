import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { parseDocument, DomUtils } from 'htmlparser2'
import { collection, labels, themes } from '../research/investigations/collection.js'
import plates from '../research/investigations/plates.json' with { type: 'json' }
import reviewed from '../research/newspapers/reviewed/gale.json' with { type: 'json' }
import { database } from './local.js'
import { storyTarget } from '../worker/donate/story.js'
import { readingBySlug } from '../worker/reader.js'
import worker from '../worker/index.js'

const get = (path, env = {}, method = 'GET') =>
  worker.fetch(new Request('https://everylostship.com' + path, { method }), env)

test('each reading links to named sources and each event to real profiles in its region', () => {
  const slugs = new Set()
  const ids = new Set()
  for (const s of collection) {
    assert.match(s.id, /^[a-z]+$/)
    assert(!ids.has(s.id))
    ids.add(s.id)
    assert(plates[s.id].rights && plates[s.id].creator && plates[s.id].alt)
    assert.equal(new Set(s.ships.map((v) => v.name)).size, s.ships.length)
    assert.deepEqual(new Set(s.ships.map((v) => v.area)), new Set(Object.keys(labels[s.id])))
    const sources = new Set(s.sources.map((r) => r.id))
    assert.equal(s.sources.length, sources.size)
    for (const r of s.sources) {
      assert.match(r.id, /^[a-z0-9-]+$/)
      assert(r.note && r.publisher && r.title)
      assert.equal(new URL(r.url).protocol, 'https:')
      if (r.transcript) assert(r.rights)
      if (r.image) assert(r.alt && r.transcript)
    }
    const cited = new Set()
    for (const part of [s.answer, s.comparison.left, s.comparison.right, ...s.ships, ...s.timeline]) {
      assert(part.refs.length > 0)
      for (const id of part.refs) cited.add(id)
    }
    assert.deepEqual(cited, sources)
    for (const e of s.timeline) {
      assert(e.ships.length)
      for (const name of e.ships)
        assert(
          s.ships.some((v) => v.name === name),
          name,
        )
    }
    for (const v of s.ships) {
      assert(v.story && v.role && v.question.endsWith('?'), v.name)
      if (v.slug) {
        assert.match(v.slug, /^[a-z0-9-]+$/)
        assert(!slugs.has(v.slug), v.slug)
        slugs.add(v.slug)
      }
    }
  }
  assert(collection.length >= 30 && slugs.size >= 100)
  assert(collection.reduce((total, s) => total + s.ships.length, 0) >= 400)
  const grouped = Object.values(themes).flat()
  assert.equal(grouped.length, collection.length)
  assert.deepEqual(new Set(grouped), new Set(collection))
  assert.equal(collection[0].id, 'gale')
  assert.deepEqual(
    new Set(collection[0].ships.map((v) => v.slug)),
    new Set(reviewed.cases.map((v) => v.slug)),
  )
})

test('the reader coexists with community investigations and exposes only static pages in the sitemap', async (t) => {
  const DB = database()
  t.after(() => DB.db.close())
  const sitemap = await (await get('/sitemaps/pages.xml', { DB })).text()
  const old = await get('/investigations')
  assert.equal(old.status, 308)
  assert.equal(old.headers.get('location'), '/investigations/')
  assert(!sitemap.includes('/investigations</loc>'))
  const index = await (await get('/investigations/')).text()
  assert.match(index, /Read the story/)
  const guide = readFileSync('public/llms.txt', 'utf8')
  const titles = new Set()
  for (const path of ['/investigations/', ...collection.map((s) => '/investigations/' + s.id)]) {
    assert(sitemap.includes(path + '</loc>'))
    if (path !== '/investigations/') assert(index.includes('href="' + path + '"'), path)
    const response = await get(path + '?s=private-test-string')
    const html = await response.text()
    assert.equal(response.status, 200, path)
    assert.equal((await get(path, {}, 'HEAD')).body, null)
    assert.match(response.headers.get('cache-control'), /^public/)
    assert(!/private-test-string|undefined|NaN/.test(html))
    assert(html.includes('rel="canonical" href="https://everylostship.com' + path + '"'))
    const elements = DomUtils.findAll(() => true, parseDocument(html).children)
    const canonical = 'https://everylostship.com' + path
    assert(guide.includes('(' + canonical + ')'))
    const content = (name) =>
      elements.find((e) => (e.attribs.name || e.attribs.property) === name)?.attribs.content
    const title = DomUtils.textContent(elements.find((e) => e.name === 'title'))
    assert(!titles.has(title))
    titles.add(title)
    assert.equal(content('og:url'), canonical)
    assert.doesNotMatch(content('robots'), /noindex|nosnippet/)
    const json = elements.find((e) => e.name === 'script' && e.attribs.type === 'application/ld+json')
    const [page, trail] = JSON.parse(DomUtils.textContent(json))['@graph']
    assert.equal(page.url, canonical)
    assert.equal(page.description, content('description'))
    assert.equal(page.image, content('og:image'))
    assert.equal(trail['@type'], 'BreadcrumbList')
    assert.equal(trail.itemListElement.at(-1).item, canonical)
    const anchors = elements.map((e) => e.attribs.id).filter(Boolean)
    const ids = new Set(anchors)
    assert.equal(anchors.length, ids.size, path)
    for (const e of elements) {
      const { href, src } = e.attribs
      if (href?.startsWith('#')) assert(ids.has(href.slice(1)), href)
      const asset = src || href
      if (asset?.startsWith('/investigations/') && asset.includes('.'))
        assert(readFileSync('public' + asset).length > 0, asset)
    }
    const s = collection.find((x) => path.endsWith('/' + x.id))
    if (s) {
      assert.equal(page['@type'], 'Article')
      assert(title.includes(s.topic) && /\d{4}/.test(title))
      assert.equal(page.headline, DomUtils.textContent(elements.find((e) => e.name === 'h1')))
      assert.deepEqual(
        page.citation.map((r) => r.url),
        s.sources.map((r) => r.url),
      )
      for (const [id, prompt, answer] of [
        ['answer', s.answer.question, s.answer.text],
        ['evidence', s.comparison.title, s.comparison.conclusion],
      ]) {
        const section = elements.find((e) => e.attribs.id === id)
        assert(DomUtils.textContent(section).includes(prompt), prompt)
        assert(DomUtils.textContent(section).includes(answer), prompt)
        const links = DomUtils.findAll((e) => e.attribs.href?.startsWith('#source-'), section.children)
        assert(links.length > 0, prompt)
        for (const link of links) {
          const note = elements.find((e) => '#' + e.attribs.id === link.attribs.href)
          const source = DomUtils.findOne((e) => e.attribs.class === 'source', note.children)
          assert(page.citation.some((r) => r.url === source.attribs.href))
        }
      }
      assert.equal(elements.filter((e) => e.name === 'details').length, s.ships.length)
      assert.equal(anchors.filter((x) => x.startsWith('step-')).length, s.timeline.length)
      const help = elements.filter((e) => e.attribs.href?.startsWith('/donate?target=story/'))
      const profiles = elements.filter((e) => e.name === 'details')
      assert.equal(help.length, s.ships.length + 1)
      assert.equal(help[0].attribs.href, help[1].attribs.href)
      s.ships.forEach((v, i) => {
        const { task, extended } = storyTarget(s.id, String(i))
        assert.equal(task.id, 'story/' + s.id + '/' + i)
        assert.equal(help[i + 1].attribs.href, '/donate?target=' + task.id)
        assert.equal(task.name, v.name)
        assert.equal(task.year, s.date)
        assert.equal(task.question, v.question)
        assert.equal(task.profile, path + '#' + profiles[i].attribs.id)
        assert.equal(task.source, s.sources.find((r) => r.id === v.refs[0]).url)
        assert.equal(extended, null)
        if (v.slug) {
          assert(html.includes('href="/wrecks/' + v.slug + '"'))
          const [link, fragment] = readingBySlug.get(v.slug).path.split('#')
          assert.equal(link, path)
          assert(ids.has(fragment))
        }
      })
    } else {
      assert.equal(page['@type'], 'CollectionPage')
      assert.deepEqual(
        page.mainEntity.itemListElement.map((r) => r.url),
        collection.map((s) => canonical + s.id),
      )
    }
  }
})

test('story assignments reject ambiguous indexes and unknown vessels', () => {
  for (const index of ['', '01', '00', '-1', '0.0', '0 ', '0/1', '99', 0, undefined, 'length', 'constructor'])
    assert.equal(storyTarget('gale', index), null)
  assert.equal(storyTarget('unknown', '0'), null)
  assert.equal(storyTarget('titanic', '0').task.name, 'Titanic')
})

test('homepage links directly to the illustrated shelf and featured stories alongside community research', () => {
  const home = readFileSync('public/index.html', 'utf8')
  assert.match(home, /<nav id="menu">[^]*?href="\/investigations\/"/)
  assert(home.includes('Read ' + collection.length + ' illustrated investigations'))
  for (const s of collection.slice(0, 3)) {
    assert(home.includes('href="/investigations/' + s.id + '"'))
    assert(readFileSync('public/welcome/' + s.id + '.webp').length > 0)
  }
  assert(home.includes('href="/community.html"'))
})
