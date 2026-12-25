import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { environment } from './campaign-kit.js'
import { readFinalVoyage, readSanctuary } from '../worker/campaign-lakes.js'
import { seriesOf } from '../worker/campaign-prose.js'
import { issueSummary } from '../worker/campaign-brief.js'

const dev = JSON.parse(readFileSync('research/campaign/lakes.json')).explore
const url = 'https://thunderbay.noaa.gov/shipwrecks/william_h_stevens.html'
const entry = { url, section: 'wrecked' }
const name = 'William H. Stevens'
const topic = { vessel: name, year: 1863 }
const label = 'November 15, 1863'
function template(vessel = name, printed = label) {
  return `<title>${vessel} | Thunder Bay National Marine Sanctuary</title>
<article class="col-md-8"><section>
<h1><em>${vessel}</em></h1>
<p><strong>Vessel Type:</strong> Sail: test vessel</p>
<p><strong>Restricted:</strong> private fragment</p>
<p><strong>Built:</strong> 1844 by the test firm</p>
<p><strong>Wrecked:</strong> ${printed}</p>
<p><strong>Description:</strong> The schooner <em>${vessel}</em> was stranded. A later sinking happened after the ship was abandoned.</p>
</section></article>`
}
const article = template()
const wu = 'https://www.wisconsinshipwrecks.org/Vessel/Details/37'
const tale =
  '<title>Arrow (1852) - WI Shipwrecks</title><span class="title one">Arrow (1852)</span>' +
  '<div class="f-data">Year Built: <span>1852 </span></div><div class="title one">Final Voyage</div><div class="spacer-orange"></div>' +
  '<br />April 30, 1883. The schooner <i>Arrow</i> ran aground during a fierce winter storm.</div>'

test('a unique explicit dated label on a first party page dates only the printed field', () => {
  const read = (page, a = {}, link = url) => readSanctuary({ ...topic, ...a }, link, page)
  assert.equal(read(article).printed, '1863-11-15')
  assert.equal(seriesOf(new URL(url)), seriesOf(new URL('https://www.noaa.gov/news/one')))
  for (const invalid of [
    template('William Stevens'),
    template('William H. Stevens II'),
    template('William H. Stevens?'),
    article.replace('<title>William', '<title>Walter'),
    article.replace('schooner <em>William', 'schooner <em>Andrew'),
    article.replace('The schooner', 'Her sister ship, the schooner'),
    article.replace('was stranded', 'was misidentified'),
    article.replace('<p><strong>Wrecked:', '<div hidden><p><strong>Wrecked:'),
    article.replace('</section>', '<p>Correction: the label was wrong.</p></section>'),
    article.replace('was stranded', 'was possibly lost'),
    article.replace('Built:', 'Rebuilt:'),
    article.replace('1844 by', '1864 by'),
    article.replace('<p><strong>Wrecked:', '<!--<p><strong>Wrecked:'),
    article + '<h1>other</h1>',
    article.replace('Wrecked:', 'Wrecked: November 12, 1863'),
    article.replace('Wrecked:', 'Recovered:'),
    article.replace('1863', '186\u202e3'),
    article.replace('Wrecked:</strong>', 'Wrecked:</strong> not'),
    article.replace('Wrecked:', 'Possibly Wrecked:'),
    article.repeat(2),
    article + ' Wrecked: February 9, 1863',
    template(name, 'November 31, 1863'),
    template(name, 'February 29, 1863'),
    template(name, 'November 1863'),
    template(name, 'November 15, 1863/64'),
    template(name, 'November 15, 1864'),
    template(name, 'November 15, 1862'),
    article.replace('Wrecked:', 'Wrecked:</strong> <script>bad</script><strong>'),
    article + 'x'.repeat(190000),
    null,
    {},
    false,
  ])
    assert.equal(read(invalid), undefined)
  for (const b of [
    { ambiguous: true },
    { uncertain: true },
    { caution: 'possibly' },
    { vessel: 'Stevens' },
    { vessel: 'W. H. Stevens' },
    { year: 1864 },
  ])
    assert.equal(read(article, b), undefined)
  for (const link of [
    'http://example.com/',
    url + '#wrecked',
    url + '?notes=yes',
    url.replace('https://', 'http://'),
    url.replace('noaa.gov', 'noaa.gov.ex.co'),
    url.replace('thunderbay', 'bad'),
    url.replace('.html', '%2ehtml'),
    url.replace('/shipwrecks/', '/login/'),
  ])
    assert.equal(read(article, {}, link), undefined)
})
test('the same label can move one space over the end of emphasis without relaxing name or day', () => {
  const read = (s) => readSanctuary(topic, url, s)
  const shifted = article.replaceAll(':</strong> ', ': </strong>').replaceAll('</p>', ' </p>')
  assert.deepEqual(read(shifted), read(article))
  const main = shifted.replace('<article', '<main role="main"><article') + '</main>'
  assert.deepEqual(read(main), read(article))
  assert.equal(read(main.replace('<main role="main">', '<main hidden>')), undefined)
  assert.equal(read(main + '<main role="main"></main>'), undefined)
  assert.deepEqual(read(article.replace('abandoned.</p>', 'abandoned. </p>')), read(article))
  for (const bad of [
    shifted.replace(' </strong>1844', '  </strong>1844'),
    shifted.replace(' </strong>1844', ' </strong><i>1844</i>'),
    shifted.replace(' </strong>November', ' </strong>Not November'),
    shifted.replace(' </strong>November', '</strong>November'),
    shifted.replace(' </strong>November', ' </strong><br/>November'),
    shifted.replace('Wrecked: ', 'Wrecked: </strong><p><strong>Wrecked: '),
    shifted.replace(' </strong>November', ' </strong>December 32, 1863 or November'),
    shifted.replace(' </strong>November', ' </strong><script>November'),
    shifted.replace(' </strong>November', ' </strong><!--November'),
    shifted.replace('</section>', '<p>Corrected in an erratum.</p></section>'),
    shifted.replace('</section>', '<p><strong>Wrecked circa</strong> 1862</p></section>'),
    shifted.replace('schooner <em>', 'schooner <em>Other '),
    shifted.replace('by the test firm', 'by the wrong firm, possibly'),
  ])
    assert.equal(read(bad), undefined)
})

test('the single unprefixed class requires a matching class and subject in the first sentence', () => {
  const read = (s) => readSanctuary(topic, url, s)
  const barge = article
    .replace('Sail: test vessel', 'Barge')
    .replace('The schooner', 'The barge')
    .replace('Built:</strong> ', 'Built: </strong>')
  const printed = read(barge)
  assert.equal(printed.printed, read(article).printed)
  assert.equal(printed.label, read(article).label)
  assert.notEqual(printed.work, read(article).work)
  for (const bad of [
    barge.replace('The barge', 'The schooner'),
    barge.replace('The barge', 'Another vessel towed the barge'),
    barge.replace('The barge', 'The barge <em>Another</em> and'),
    barge.replace('Barge', 'Schooner'),
    barge.replace('Barge', 'Barge?'),
    barge.replace('The barge', 'The hidden barge'),
    barge.replace('The barge', 'The barge that carried'),
    barge.replace('1844', '1863'),
    barge.replace('</em> was', '</em> may have been'),
  ])
    assert.equal(read(bad), undefined)
})

test('an earlier NOAA layout pairs title, launch year, name, day and description without sharing site fields', () => {
  const source = article
    .replace('<title>', '<title> ')
    .replace('<h1><em>', '<h1><i>')
    .replace('</em></h1>', '</i></h1>')
    .replace('Sail: test vessel', 'Motor: Tug')
    .replace('Built:</strong> 1844 by the test firm', 'Launched: </strong>1844 in Example Harbor')
  const read = (s) => readSanctuary(topic, url, s)
  const result = read(source)
  assert.equal(result.printed, '1863-11-15')
  assert.doesNotMatch(JSON.stringify(result), /private|restricted/i)
  for (const bad of [
    source.replace('Launched: ', 'Launched: </strong>1847 by other<p><strong>Launched: '),
    source.replace('Launched: ', 'Rebuilt: '),
    source.replace('1844', '1863'),
    source.replace('in Example Harbor', 'in <script>click</script>'),
    source.replace('<i>', '<em>'),
    source.replace('</i>', '</em>'),
    source.replace('<i>', '<i hidden>'),
    source.replace('<title> ', '<title>'),
    source.replace('Motor: Tug', 'Motor: <i>Tug</i>'),
    source.replace('Wrecked:', 'Former name:'),
    source.replace('November 15, 1863', 'November 14 or 15, 1863'),
    source.replace('The schooner <em>', 'The schooner <em>Elsewhere</em> struck the <em>'),
  ])
    assert.equal(read(bad), undefined)
})

test('underscore and hyphen slugs still have to identify the displayed vessel exactly', () => {
  const link = (stem) => url.replace('william_h_stevens', stem)
  for (const stem of ['william-h-stevens', 'william_h_stevens', 'williamhstevens']) {
    assert.equal(readSanctuary(topic, link(stem), article).printed, '1863-11-15')
  }
  for (const stem of [
    'stevens',
    'the-william-h-stevens',
    'william_h_stevens2',
    'william.h.stevens',
    'william--h-stevens',
    'william__h_stevens',
    'william-%68-stevens',
    '-william-h-stevens',
    'william-h-stevens-',
    'william-h-stevens/',
    'william_h-stevens/index',
    'william+h+stevens',
    'william-h-stevens.html#',
    'william-h-stevens_',
    'william-h-stevenſ',
  ])
    assert.equal(readSanctuary(topic, link(stem), article), undefined)
})
test('a Wisconsin chapter never becomes a typed reading, including its calendar heading', () => {
  const check = (line, subject = {}) => readFinalVoyage({ vessel: 'Arrow', year: 1883, ...subject }, wu, line)
  const ref = check(tale)
  assert.deepEqual(Object.keys(ref), ['article'])
  for (const p of [
    tale.replace('1883', '1882'),
    tale.replace('Arrow', 'New Arrow'),
    tale.replace('<i>Arrow', '<i>Quiver'),
    tale.replace('Year Built: <span>1852', 'Year Built: <span>1832'),
    tale.replace('ran aground', 'did not run aground'),
    tale.replace('Final Voyage', 'Service History'),
    tale.replace('30,', '31,'),
    tale + tale,
    tale.replace('<i>Arrow', '<script>Arrow'),
    tale.replace('ran aground', 'was a visitor'),
  ])
    assert.equal(check(p), undefined)
  assert.equal(check(tale, { ambiguous: true }), undefined)
})

test('a metadata day cannot back a stage, a joint reading, a goal or a chronology', () => {
  const summary = issueSummary(
    { catalogDate: '1863-11-15', focus: 'date' },
    [{ field: 'sanctuary.date', value: '1863-11-15', n: 2, votes: 2 }],
    [],
  )
  assert.deepEqual(summary.events, [])
  assert.deepEqual(summary.chronology, [])
  assert.match(summary.precautions[0].message, /printed label/)
})
test('only the server reads the label, fields cannot be supplied and a withdrawal removes its single family vote and credit', async (t) => {
  const { start, brief, articles, counts, awards, share, verify, n } = await environment(t)
  const key = dev[2]
  const a = await start('lake-author', { key })
  assert.match(a.plan.file.wrecked, /printed/i)
  assert.match(a.plan.how.join(' '), /Great Lakes handoff/)
  const hidden = await start('lake-no-history', { key, blind: true })
  assert.doesNotMatch(hidden.plan.how.join(' '), /Great Lakes handoff|Historical Collections/)
  await hidden.stop()
  assert.ok(a.plan.file.formats)
  for (const b of [
    { ...entry, day: label },
    { ...entry, excerpt: label },
    { ...entry, qualification: 'original' },
    { ...entry, url: url + '?x=2' },
    { ...entry, url: url + '#field' },
    { ...entry, url: url.replace('gov', 'gov.net') },
    { ...entry, url: wu },
  ])
    await a.file(b, 400)
  assert.deepEqual(counts, {})
  articles.set(url, (opt) => {
    assert.equal(opt.redirect, 'manual')
    return new Response(article, { headers: { 'content-type': 'text/html;charset=utf-8' } })
  })
  const posted = await a.file(entry)
  assert.equal(posted.counted, true)
  assert.equal(posted.method, 'thunderbay')
  assert.deepEqual(posted.signals, { 'sanctuary.date': '1863-11-15' })
  assert.equal(counts[url], 1)
  assert.equal((await a.file(entry)).replay, true)
  assert.equal(counts[url], 1)
  const b = await brief(key)
  assert.equal(b.checked, 1)
  assert.equal(b.backed, false)
  assert.equal(b.citations[0].stage, 'sanctuary')
  assert.ok(b.citations[0].locator.includes('Wrecked'))
  assert.doesNotMatch(JSON.stringify(b), /private fragment|was stranded|was abandoned|schooner|Bearer /)
  assert.equal(n('campaign_pairs'), 0)
  assert.equal(n('campaign_incident_days'), 0)
  assert.equal(awards().length, 1)
  const c = await start('same-authority', { key })
  const second = await c.file(entry)
  assert.equal(second.counted, false)
  assert.equal(awards().length, 1)
  await share(a.auth, posted.id, false)
  assert.equal(awards().length, 1)
  assert.equal(awards()[0].item, second.id)
  assert.equal((await brief(key)).checked, 1)
  await share(c.auth, second.id, false)
  assert.equal(awards().length, 0)
  assert.equal((await brief(key)).fields.length, 0)
  await share(a.auth, posted.id, true)
  assert.equal(awards().length, 1)
  verify()
})
test('no fallback to another page, ranked extracts, redirected pages, current site data or unsupported markup', async (t) => {
  const { start, articles, brief, counts, awards, verify } = await environment(t)
  const key = dev[2]
  const responses = [
    () => Response.redirect('https://www.noaa.gov', 302),
    () => new Response(article, { headers: { 'content-type': 'application/javascript' } }),
    () =>
      new Response(article.replace('Wrecked:', 'Recorded:'), { headers: { 'content-type': 'text/html' } }),
    () => new Response(article + 'x'.repeat(181000), { headers: { 'content-type': 'text/html' } }),
    () => {
      throw Error('time limit')
    },
  ]
  for (const [i, upstream] of responses.entries()) {
    articles.set(url, upstream)
    const r = await (await start('blocked' + i, { key })).file(entry)
    assert.equal(r.outcome, 'unmatched')
    assert.equal(r.visible, false)
    assert.equal(r.counted, false)
  }
  assert.equal(counts[url], responses.length)
  assert.deepEqual((await brief(key)).fields, [])
  assert.deepEqual(awards(), [])
  verify()
})
test('a dated voyage is passed on for context with no claim, credit or coordinates', async (t) => {
  const { start, brief, articles, awards, share, verify } = await environment(t)
  const key = dev[3]
  const a = await start('voyage', { key })
  articles.set(wu, tale)
  const r = await a.file({ url: wu, section: 'reference' })
  assert.equal(r.confidence, 'reference')
  assert.equal(r.method, 'wisconsin')
  assert.equal(r.counted, false)
  const b = await brief(key)
  assert.equal(b.followUp.url, wu)
  assert.deepEqual(b.fields, [])
  assert.equal(b.checked, 0)
  assert.equal(awards().length, 0)
  assert.doesNotMatch(JSON.stringify(b), /winter storm|30, 1883|Year Built/)
  await share(a.auth, r.id, false)
  assert.equal((await brief(key)).followUp, undefined)
  verify()
})

test('a rejected publisher URL reports a client error and frees the same assignment for a correction', async (t) => {
  const { start, articles, counts, n, awards, verify } = await environment(t)
  const a = await start('recover-link', { key: dev[2] })
  const untitled = { ...entry, url: url.replace('william_h_stevens', 'non--canonical-name') }
  assert.match((await a.file(untitled, 400)).error, /exact NOAA/)
  assert.equal(n('campaign_intake'), 0)
  assert.equal(n('campaign_receipts'), 0)
  assert.deepEqual(counts, {})
  assert.equal((await a.next()).assignment, a.plan.assignment)
  articles.set(url, () => new Response(article, { headers: { 'content-type': 'text/html' } }))
  const report = await a.file(entry)
  assert.equal(report.counted, true)
  assert.equal(n('campaign_intake'), 0)
  assert.equal(n('campaign_receipts'), 1)
  assert.equal(awards().length, 1)
  verify()
})

test('the public article path can use hyphens without authorizing an arbitrary vessel', async (t) => {
  const { start, articles, brief, verify } = await environment(t)
  const key = dev[2]
  const doc = (stem) => ({ ...entry, url: url.replace('william_h_stevens', stem) })
  for (const [i, stem] of ['another-wreck', 'william-h-stevens'].entries()) {
    const a = await start('compound-name-' + i, { key })
    const b = doc(stem)
    articles.set(b.url, () => new Response(article, { headers: { 'content-type': 'text/html' } }))
    const r = await a.file(b)
    assert.equal(r.counted, i === 1)
    assert.equal(r.visible, i === 1)
    assert.equal((await brief(key)).citations.length, i)
  }
  verify()
})

test('the selected Wrecked day survives site edits, rejects ambiguous templates and loses support only on an independently read different label', async (t) => {
  const { articles, start, brief, call, owner, n, awards, verify, db } = await environment(t)
  const key = dev[2]
  const a = await start('collection', { key })
  articles.set(url, () => new Response(article, { headers: { 'content-type': 'text/html' } }))
  const receipt = await a.file(entry)
  assert.equal(receipt.counted, true)
  const initial = awards()
  const auth = await owner(68)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const compare = async (page, want, n) => {
    now += 7 * 3600000
    db.exec('UPDATE web_sessions SET expires=' + (now + 99999999))
    articles.set(url, () => new Response(page, { headers: { 'content-type': 'text/html' } }))
    const result = await call('campaign/check', auth, { id: receipt.id })
    assert.equal(result.result, want)
    const record = await brief(key)
    assert.equal(record.checked, n)
    assert.deepEqual(awards(), n ? initial : [])
    assert.equal(record.fields.length > 0, !!n)
    verify()
  }
  await compare(article.replace('private fragment', 'a new field'), 'same', 1)
  await compare(
    article.replace('Wrecked:</strong> ', 'Wrecked: </strong>').replace('abandoned.</p>', 'abandoned. </p>'),
    'same',
    1,
  )
  await compare(article + article, 'inconclusive', 1)
  await compare(template('Another Name'), 'inconclusive', 1)
  await compare(template(name, 'November 16, 1863'), 'changed', 0)
  assert.equal((await brief(key)).citations[0].recheck.hold, 'changed')
  await compare(article, 'same', 1)
  assert.equal(n('campaign_rechecks'), 6)
  assert.equal(n('campaign_reopening'), 0)
})

test('a missing space in a printed date cannot loosen the title, year or month tests', () => {
  const read = (x) => readSanctuary(topic, url, template(name, x))
  assert.deepEqual(read('November 15,1863'), read(label))
  for (const bad of [
    'November 31,1863',
    'November 15,1864',
    'November 15, 1863/1864',
    'November 15,1863 or 1864',
    'November 15,18 63',
  ])
    assert.equal(read(bad), undefined)
})

test('a winter fire with a date in the first sentence can only leave a link for another reader', () => {
  const check = (page, subject = {}) => readFinalVoyage({ vessel: 'Arrow', year: 1883, ...subject }, wu, page)
  const text = tale.replace(
    /April.*<\/div>/,
    'The <i>Arrow</i> was wintering at the docks of the Sample Company when, on January 12, 1883, it caught on fire and was destroyed.</div>',
  )
  assert.deepEqual(Object.keys(check(text)), ['article'])
  assert.equal(check(text, { uncertain: true }), undefined)
  for (const [a, b] of [
    ['January', 'June 30 or January'],
    ['12,', '32,'],
    ['1883', '1884'],
    ['<i>Arrow', '<i>Arrow IV'],
    ['was wintering', 'was probably wintering'],
    ['it caught', 'it never caught'],
    ['it caught', 'another ship caught'],
    ['was destroyed', 'was damaged'],
    ['it caught', 'it <script>caught'],
    ['Final Voyage', 'Other'],
  ])
    assert.equal(check(text.replace(a, b)), undefined)
})
