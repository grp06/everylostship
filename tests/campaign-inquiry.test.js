import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { environment } from './campaign-kit.js'
import { readInquiry, inquiryFor } from '../worker/campaign-inquiry.js'

const sets = JSON.parse(readFileSync('research/campaign/inquiries.json'))
const key = sets.reports[4]
const title = 'Grounding of general cargo vessel Carrier'
const url =
  'https://www.gov.uk/maib-reports/grounding-of-general-cargo-vessel-carrier-at-raynes-jetty-in-llanddulas-wales'
const reference = { title, url, collection: 'maib', edition: 'e', basis: 'report_candidate' }
const subject = { existing: [reference], editions: ['e'], vessel: 'Carrier', year: 2012 }
const urlBody = { url, section: 'occurrence' }
const link = new URL(url).pathname
const api = 'https://www.gov.uk/api/content' + link
const example = 'At 0350 on 3 April 2012, the cargo ship Carrier grounded in the North Sea.'
function report(p = example) {
  // Synthetic, including the broad water. No volunteers or external sources in the fixture.
  return {
    schema_name: 'specialist_document',
    document_type: 'maib_report',
    locale: 'en',
    base_path: link,
    withdrawn_notice: {},
    title,
    public_updated_at: '2015-02-12T00:00:00Z',
    links: {
      primary_publishing_organisation: [
        { base_path: '/government/organisations/marine-accident-investigation-branch' },
      ],
    },
    details: {
      metadata: { date_of_occurrence: '2012-04-03', report_type: 'investigation-report' },
      body: '<h3 id="summary">Summary</h3>\n<p>' + p + '</p>\n<p>Do not expose a second paragraph.</p>',
    },
  }
}
const read = (p, changes = {}) =>
  readInquiry({ ...subject, ...changes }, reference, typeof p === 'string' ? report(p) : p)
const withDay = { 'occurrence.date': '2012-04-03' }
test('inquiry reader binds the field to its authority, edition and linked subject', () => {
  const doc = report()
  assert.equal(inquiryFor(subject).url, url)
  assert.equal(inquiryFor({ ...subject, editions: ['e2'] }), undefined)
  assert.equal(inquiryFor({ ...subject, existing: [reference, reference] }), undefined)
  for (const bad of [
    url + '?q=x',
    url + '#summary',
    url + '.pdf',
    url + '/',
    url.replace('www.gov.uk', 'www.gov.uk.invalid'),
    url.replace('/maib-', '/api/content/maib-'),
  ]) {
    assert.equal(inquiryFor({ ...subject, existing: [{ ...reference, url: bad }] }), undefined)
  }
  for (const bad of [
    { ...doc, locale: 'fr' },
    { ...doc, schema_name: 'report' },
    { ...doc, document_type: 'news' },
    { ...doc, links: {} },
    { ...doc, links: { primary_publishing_organisation: [] } },
    { ...doc, title: title + ' II' },
    { ...doc, title: [] },
    { ...doc, base_path: link + '/other' },
    { ...doc, withdrawn_notice: { why: 'withdrawn' } },
    { ...doc, withdrawn_notice: null },
    {
      ...doc,
      details: { ...doc.details, metadata: { ...doc.details.metadata, report_type: 'safety-bulletin' } },
    },
    ...['2012-04-31', '2012-02-30', '2012', '2012-4-3', '2100-01-01', '3 April 2012', undefined].map(
      (date_of_occurrence) => ({
        ...doc,
        details: { ...doc.details, metadata: { ...doc.details.metadata, date_of_occurrence } },
      }),
    ),
    ...[
      'x',
      '<p>' + example + '</p>',
      doc.details.body + doc.details.body,
      '<h2 id="summary">Summary</h2><p><del>' + example + '</del></p>',
      '<h2 id="summary">Summary</h2><p>' + example + '<script>rewrite date</script></p>',
    ].map((body) => ({ ...doc, details: { ...doc.details, body } })),
  ])
    assert.equal(read(bad), undefined)
  assert.equal(read(doc, { vessel: 'Carrie' }), undefined)
  assert.equal(read(doc, { vessel: 'Cargo Ship' }), undefined)
  assert.equal(read(doc, { vessel: 'Stern' }), undefined)
  assert.equal(read(example.replace('Carrier', 'Carrier II')), undefined)
  assert.equal(readInquiry({ ...subject, existing: [] }, reference, doc), undefined)
  assert.equal(readInquiry(subject, { ...reference, title: 'a' }, doc), undefined)
})

test('an occurrence is not a loss, the calendar is checked twice, and ambiguity earns no signals', () => {
  const result = read(example)
  assert.deepEqual(result.fields, {
    ...withDay,
    'grounding.date': '2012-04-03',
    'grounding.year': '2012',
    'grounding.water': 'North Sea',
  })
  for (const condition of [{ ambiguous: true }, { caution: 'review' }, { uncertain: true }, { year: 2011 }]) {
    assert.deepEqual(read(example, condition).fields, {})
  }
  for (const sentence of [
    example.replace('3 April', '2 April'),
    example.replace('3 April', 'April'),
    example.replace('3 April', '3 Apr'),
    example.replace('3 April', '31 April'),
    example + ' A second ship grounded on 4 April 2012.',
    example.replace('grounded', 'did not ground'),
    example.replace('grounded', 'allegedly grounded'),
    example.replace('grounded', 'possibly grounded'),
    example.replace('grounded', 'never grounded'),
    example.replace('grounded', 'was reported incorrectly to be aground'),
    example + ' A correction was issued.',
    example.replace('At 0350', 'During a training exercise'),
  ])
    assert.deepEqual(read(sentence)?.fields || {}, {}, sentence)
  for (const sentence of [
    example.replace('grounded', 'was rescued'),
    example.replace(
      'the cargo ship Carrier grounded',
      'the trawler Mexico sank while the ship Carrier stood by',
    ),
    example.replace('grounded', 'was on its way to assist another ship that sank'),
    example.replace('grounded', 'refloated'),
    example.replace('grounded', 'sank a fishing boat'),
    example.replace('grounded', 'almost grounded'),
    example.replace('At 0350 on', 'The log for Carrier was published on'),
    'The master of Carrier reported on 3 April 2012 that the ship had grounded.',
  ])
    assert.deepEqual(read(sentence)?.fields || {}, withDay, sentence)
  const a = read(example.replace('in the North Sea', 'off the coast of Scotland'))
  assert.equal(a.fields['grounding.region'] || a.fields['grounding.country'], 'Scotland')
  for (const phrase of [
    'near a ship bound for Scotland',
    'off a North Sea ferry bound for Wales',
    'in Scotland en route to Spain',
    'near 45° N',
    'on the approach to the use of North Sea',
    'in the North Sea by a Scottish rescue team',
    'on a passage to Ireland',
  ]) {
    const v = read(example.replace('in the North Sea', phrase))
    assert.ok(!Object.keys(v?.fields || {}).some((k) => /\.(water|country|region)$/.test(k)), phrase)
  }
})

test('multi-ship reports do not transfer a subsequent sinking to the other vessel', () => {
  const title = 'Collision between trawlers Sunrise and Carrier resulting in Sunrise sinking'
  const b = { ...subject, existing: [{ ...reference, title }] }
  const j = {
    ...report(
      'At 2200 on 3 April 2012, the trawler Sunrise collided with the fishing trawler Carrier. Sunrise then sank.',
    ),
    title,
  }
  const result = readInquiry(b, b.existing[0], j)
  assert.deepEqual(result.fields, { ...withDay, 'collision.date': '2012-04-03', 'collision.year': '2012' })
  assert.deepEqual(readInquiry({ ...b, vessel: 'Sunrise' }, b.existing[0], j).fields, result.fields)
  const first = readInquiry(b, b.existing[0], {
    ...j,
    details: { ...j.details, body: j.details.body.replace('collided', 'subsequently collided') },
  })
  assert.equal(first?.fields['collision.date'], undefined)
})

test('a pinned URL is independently opened, survives retry only once, and withdraws cleanly', async (t) => {
  const { articles, counts, start, share, brief, awards, call } = await environment(t)
  const a = await start('inquiry-reader', { key })
  assert.equal(a.plan.leads.find((x) => x.collection === 'maib').url, url)
  assert.match(a.plan.file.section, /occurrence/)
  for (const b of [
    { ...urlBody, when: '2012-04-03' },
    { ...urlBody, excerpt: example },
    { ...urlBody, qualification: 'original' },
    { ...urlBody, section: 'loss' },
    { ...urlBody, url: url + '/' },
    { ...urlBody, url: url + '?x=1' },
    { ...urlBody, url: 'https://www.gov.uk/maib-reports/any-other-ship' },
  ])
    await a.file(b, 400)
  assert.deepEqual(counts, {})
  articles.set(api, (opts) => {
    assert.equal(opts.method, 'GET')
    assert.equal(opts.redirect, 'manual')
    assert.equal(opts.headers.Authorization, undefined)
    return Response.json(shoreDoc())
  })
  const posted = await a.file(urlBody)
  assert.equal(posted.outcome, 'reading')
  assert.equal(posted.counted, true)
  assert.equal(posted.credit.points, 5)
  assert.equal((await a.file(urlBody)).id, posted.id)
  assert.deepEqual(counts, { [api]: 1 })
  const b = await brief(key)
  assert.equal(b.checked, 1)
  assert.equal(b.citations[0].url, url)
  assert.match(b.citations[0].licence, /nationalarchives/)
  assert.match(b.citations[0].locator, /Summary/)
  assert.equal(b.fields.find((f) => f.field === 'occurrence.date').state, 'one reading')
  assert.equal(b.events.length, 1)
  assert.equal(b.events[0].type, 'grounding')
  assert.deepEqual(b.chronology, [])
  assert.equal(b.citations[0].version, 3)
  assert.match(b.citations[0].locator, /Location/)
  assert.equal(b.joint.length, 1)
  assert.equal(b.joint[0].area, 'Scotland')
  assert.equal(b.joint[0].day, '2012-04-03')
  assert.equal(b.joint[0].stage, 'grounding')
  assert.equal(b.joint[0].support, 1)
  assert.deepEqual(b.joint[0].evidence, [posted.id])
  assert.equal(b.fields.find((f) => f.field === 'grounding.country').state, 'one reading')
  assert.equal(awards().length, 1)
  assert.doesNotMatch(JSON.stringify(b), /Amber Bank|Clear Sound|Location:|example.invalid/)

  assert.equal(b.precautions[0].type, 'report metadata')
  assert.match(b.citations[0].contributor.name, /inquiry-reader/)
  for (const secret of [a.session.id, a.session.key, a.plan.stamp, a.plan.assignment])
    assert.equal(JSON.stringify(b).includes(secret), false)
  assert.doesNotMatch(JSON.stringify(b), /At 0350|expose a second|api\/content|Bearer /)
  await share(a.auth, posted.id, false)
  const after = await brief(key)
  assert.deepEqual(after.fields, [])
  assert.deepEqual(after.joint, [])
  assert.deepEqual(after.events, [])
  assert.deepEqual(after.citations, [])
  assert.equal(awards().length, 0)
  await share(a.auth, posted.id, true)
  assert.equal((await brief(key)).checked, 1)
  assert.deepEqual((await brief(key)).joint, b.joint)
  assert.equal(awards().length, 1)
  const unrelated = await start('other')
  await unrelated.file(urlBody, 400)
  assert.equal(counts[api], 1)
  assert.equal((await call('campaign/me', a.auth, {})).sessions.length, 1)
})

test('a failed or ambiguous official check cannot be converted to support', async (t) => {
  const { articles, brief, counts, start, awards } = await environment(t)
  let i = 0
  for (const bad of [
    () => new Response('', { status: 302, headers: { Location: 'https://www.gov.uk/other' } }),
    () => new Response('<html></html>'),
    () => Response.json({ ...report(), withdrawn_notice: { date: '2021' } }),
    () => Response.json({ ...report(), base_path: '/maib-reports/stale' }),
    () => Response.json(report('On 2 April 2012 the ship Sprig sank and grounded.')),
    () => Response.json({ ...report(), title: title + ' II' }),
    () => Response.json({ text: 'not a report' }),
    () => new Response('x'.repeat(600001), { headers: { 'content-type': 'application/json' } }),
  ]) {
    const a = await start('no-report-' + i++, { key })
    articles.set(api, bad)
    const item = await a.file(urlBody)
    assert.equal(item.outcome, 'unmatched')
    assert.equal(item.visible, false)
  }
  assert.equal((await brief(key)).sourceCount, 0)
  articles.set(api, () => Response.json(report(example.replace('3 April', '4 April'))))
  const x = await start('open-index', { key })
  const lead = await x.file(urlBody)
  assert.equal(lead.confidence, 'index')
  assert.equal(lead.counted, false)
  assert.equal((await brief(key)).fields.length, 0)
  assert.equal(Object.keys(counts).length, 1)
  assert.equal(awards().length, 0)
})

test('opening calendars belong to a specific subject and event, including clock qualifiers', () => {
  const event = '2012-04-03'
  function parse(line, headline = title) {
    const link = { ...reference, title: headline }
    return (
      readInquiry({ ...subject, existing: [link] }, link, { ...report(line), title: headline })?.fields || {}
    )
  }
  for (const when of [
    'At about 0325 (UTC plus 1) on 3 April 2012',
    'On 3 April 2012 at 0540 local time',
    'On the 3 April 2012',
    'In the early hours of 3 April 2012',
    'On the evening of 3 April 2012',
    'At approximately 0112 UTC on 3 April 2012',
  ]) {
    const line = when + ', the 9.8m wooden trawler Carrier BCK 300 grounded near the quay.'
    assert.equal(parse(line)['grounding.date'], event, line)
    const v = parse(
      when + ', the 13.6 metre beam trawler Carrier capsized suddenly while turning.',
      'Capsize and sinking of trawler Carrier',
    )
    assert.equal(v['capsizing.date'], event, line)
    assert.equal(v['sinking.date'], undefined, line)
    assert.equal(parse(line, 'Capsize of trawler Carrier')['grounding.date'], undefined)
  }
  for (const line of [
    'On 3 April 2012, the trawler Carrier grounded on rocks and sank.',
    'On 3 April 2012, the trawler Carrier grounded in the North Sea?',
    'On 3 April 2012, the trawler Carrier grounded in the North Sea in a simulation.',
    'On 3 April 2012, the trawler Carrier grounded in the North Sea in a drill.',
    'At 2401 on 3 April 2012, the carrier Carrier grounded.',
    'Between 0150 and 0350 on 3 April 2012, the cargo vessel Carrier grounded.',
    'At 0330 on or before 3 April 2012, the vessel Carrier grounded.',
    'On 3 April 2012 at 0130 and 0310 the trawler Carrier grounded.',
    'On 3 April 2012, the trawler Carrier II grounded near the quay.',
    'On 3 April 2012, the trawler Carrier was found grounded.',
    'On 3 April 2012, the trawler Carrier grounded another boat.',
    'On 3 April 2012, the trawler Carrier grounded while the cargo vessel Star capsized.',
    'On 3 April 2012, the trawler Carrier did not run aground.',
    'On 3 April 2012, the trawler Carrier was en route to assist a grounded vessel.',
  ])
    assert.deepEqual(
      Object.keys(parse(line)).filter((k) => !k.startsWith('occurrence.')),
      [],
      line,
    )
})

test('the casualty caption and an opening fire must bind this name to this day', () => {
  function stages(line, headline = title) {
    const link = { ...reference, title: headline }
    const parsed = readInquiry({ ...subject, existing: [link] }, link, { ...report(line), title: headline })
    return Object.fromEntries(
      Object.entries(parsed?.fields || {}).filter(([k]) => !k.startsWith('occurrence.')),
    )
  }
  const day = '2012-04-03'
  const cover = 'Report on the investigation of the grounding of Carrier off Calder 3 April 2012.'
  const event =
    'At approximately 1950 on 3 April 2012, a fire started in the crew mess room of the fishing vessel Carrier while alongside in Dartmouth.'
  const heading = 'Fire on board fishing trawler Carrier resulting in extensive damage'
  assert.deepEqual(stages(event, heading), { 'fire.date': day, 'fire.year': '2012' })
  assert.deepEqual(stages(event, title), {})
  assert.deepEqual(stages(cover, heading), {})
  assert.deepEqual(stages(cover), { 'grounding.date': day, 'grounding.year': '2012' })
  assert.deepEqual(stages(cover.replace('off Calder', 'near Calder, South Harbour on')), stages(cover))
  assert.deepEqual(stages('At 2011 on 3 April 2012 the fishing vessel Carrier grounded.'), stages(cover))
  for (const bad of [
    'Report issued on the investigation of the grounding of Carrier off Calder 3 April 2012.',
    cover.replace('Calder', 'Calder, Published'),
    cover.replace('Calder', 'Calder Report Approved'),
    cover.replace('Calder', 'Calder at London'),
    cover.replace('Calder', 'Publication'),
    cover.replace('Calder', 'Calder after a salvage'),
    cover.replace('Carrier', 'Carrier II'),
    cover.replace('Carrier', 'Carrier and Boyne'),
    cover.replace('grounding', 'alleged grounding'),
    cover.replace('Calder', 'Calder, assisted by Boyne'),
    cover.replace('3 April', '13 April'),
    cover.replace('Calder 3', 'Calder from 2 to 3'),
    cover + ' This report was withdrawn.',
    cover.replace('3 April', '<span hidden>3 April</span>'),
  ])
    assert.deepEqual(stages(bad), {}, bad)
  for (const bad of [
    event.replace('1950', '1950 or 2150'),
    event.replace('1950', '2459'),
    event.replace('fire started', 'fire reportedly started'),
    event.replace('fire started', 'fire drill started'),
    event.replace('fire started', 'fire may have started'),
    event.replace('crew mess room', 'cargo of the sister ship'),
    event.replace('Carrier', 'Carrier II'),
    event.replace('Carrier', 'Carrier and the tug Penny'),
    event.replace('Carrier', 'Carrier on board another ship'),
    event.replace('in Dartmouth', 'another vessel'),
    event.replace('alongside', 'assisting a vessel'),
    event.replace('Dartmouth', 'Dartmouth after a previous explosion'),
    event.replace('started in', 'almost started in'),
    event.replace('Carrier', 'Carrier near a simulation'),
    event.replace('Carrier', 'Carrier near a drill'),
    event.replace('3 April', '2 April'),
    event.replace('3 April', 'March or 3 April'),
    event + ' A dispute was reported on 19 May 2012.',
  ])
    assert.deepEqual(stages(bad, heading), {}, bad)
  for (const other of [
    heading.replace('Fire on', 'Fire drill on'),
    heading + ' and loss',
    heading + ' then sinking',
  ])
    assert.deepEqual(stages(event, other), {})
})

// Synthetic civil reports. Only the country may become a field. The
// publisher's location line is a second locator in the SAME document.
const atSite = 'On 3 April 2012, the cargo vessel Carrier ran aground on Amber Bank, Scotland.'
const qualifier = 'Location: Amber Bank, Clear Sound, Scotland.'
const shoreDoc = (p = atSite, location = qualifier) => ({ ...report(p), description: location })
const landOf = (p, subtitle) => read(shoreDoc(p, subtitle))?.fields['grounding.country']
test('a printed grounding site binds the event and broad country in two parts of the same inquiry', () => {
  const typed = read(shoreDoc())
  assert.deepEqual(typed.fields, {
    ...withDay,
    'grounding.date': '2012-04-03',
    'grounding.year': '2012',
    'grounding.country': 'Scotland',
  })
  for (const [line, where, country] of [
    [
      'On 3 April 2012 the cargo ship Carrier grounded at Amber Bank in Belmont, North Wales.',
      'Location: Amber Bank, Belmont, Wales.\r\n',
      'Wales',
    ],
    [
      'MAIB Report on the grounding of Carrier at the entrance to Amber Bay, Northern Ireland on 3 April 2012.',
      'Location: Entrance to Amber Bay, Northern Ireland.',
      'Northern Ireland',
    ],
    [
      'Report on the investigation of the grounding of Carrier off Amber Bank, Wales on 3 April 2012.',
      'Location: Off Amber Bank, Wales.',
      'Wales',
    ],
    [
      'On 3 April 2012 the cargo vessel Carrier grounded on Amber Bank off the east coast of England.',
      'Location: Amber Bank, England.',
      'England',
    ],
    [
      'At 0350 on 3 April 2012, the UK-registered cargo ship Carrier grounded off the Isle of Oak, Scotland.',
      'Location: Isle of Oak, Scotland.',
      'Scotland',
    ],
  ]) {
    assert.equal(landOf(line, where), country, line)
    assert.equal(landOf(line, where.replace('Amber', 'Other').replace('Isle', 'Other')), undefined, line)
    assert.equal(landOf(line, ''), undefined, line)
  }
})
test('a qualifier cannot supply an omitted area, move it from a later activity or resolve ambiguity', () => {
  const location = atSite.split(' on Amber')[0]
  for (const ending of [
    ' on Amber Bank.',
    ' near the boat from Amber Bank, Scotland.',
    ' on passage to Amber Bank, Scotland.',
    ' on the journey from Amber Bank, Scotland.',
    ' on its way to Amber Bank, Scotland.',
    ' before a search involving Amber Bank, Scotland.',
    ' at a buoy off Amber Bank, Scotland.',
    ' near the vessel Amber Bank, Scotland.',
    ' while approaching Amber Bank, Scotland.',
    ' at Amber Bank, Scotland, with rescue at the same place.',
    ' on Amber Bank, North Sea, England.',
    ' while on a trip from Amber Bank, Scotland.',
    ' in One Bay, England. Recovery was at Amber Bank, Scotland.',
    ' near Amber Bank, Scotland on 2 April 2012.',
    ' near Amber Bank, Scotland and a second location.',
    ' near Amber Bank, Scotland. The location was incorrect.',
    ' near Amber Bank, Scotland. This was an exercise.',
    ' near Amber Bank, Scotland. This was reported in error.',
    ' near Amber Bank, Scotland. That account was false.',
    ' near Amber Bank, Scotland. The information was revised.',
    ' on the route to Amber Bank, Scotland.',
    ' on the rescue vessel Amber Bank, Scotland.',
    ' on 50.77 N, Amber Bank, Scotland.',
    ' on Amber Bank, Scotland?',
    ' on Amber Bank, Scotland. Another incident involved Carrier II.',
  ]) {
    assert.equal(landOf(location + ending), undefined, ending)
  }
  for (const p of [
    atSite.replace('Carrier', 'Carrier II'),
    atSite.replace('Carrier', 'Carrier and Eagle'),
    atSite.replace('Carrier', 'the tow of Carrier'),
    atSite.replace('ran aground', 'did not run aground'),
    atSite.replace('ran aground', 'nearly ran aground'),
    atSite.replace('ran aground', 'reported another vessel aground'),
    atSite.replace('3 April', '2 April'),
    atSite.replace('April', 'May'),
    atSite.replace('ran aground', 'capsized'),
    'MAIB Report on the grounding of Carrier on Amber Bank, Scotland dated 3 April 2012.',
    'MAIB Report on the grounding of Carrier on Amber Bank, Scotland published on 3 April 2012.',
    'MAIB Report on the grounding of Carrier on Amber Bank, Scotland on 3 April 2012 at noon.',
    'MAIB Report on the grounding of Carrier on Amber Bank, Scotland on 3 April 2012. This was a correction.',
    'On 3 April 2012 the cargo vessel Dawn ran aground on Amber Bank, Scotland. Carrier saved the crew.',
  ])
    assert.equal(landOf(p), undefined, p)
  for (const d of [
    '',
    'Location: Other Bank, Scotland.',
    'Location: Amber Bank, Wales.',
    'Location: Amber Bank, Scotland or Wales.',
    'Location: Amber Bank, Scotland. Location: Amber Bank, Scotland.',
    'Location: Amber Bank, Scotland. Additional words.',
    'Location: Amber Bank, Scotland 2222.',
    'Port: Amber Bank, Scotland.',
    'Location: Amber Bank, Scotland / England.',
    'Location: Amber Bank, Scotland.\nFormer location',
    'Location: Amber Bank, Northern Scotland.',
    'Location: Amber Bank, Rescue, Scotland.',
    '<p>Location: Amber Bank, Scotland.</p>',
    'Location: <em>Amber Bank</em>, Scotland.',
    'Location: Amber Bank.',
    'Location: Amber Bank, Scotland. ' + 'x'.repeat(170),
    ['Location: Amber Bank, Scotland.'],
    null,
  ])
    assert.equal(landOf(atSite, d), undefined, JSON.stringify(d))
  const line = shoreDoc()
  delete line.description
  assert.equal(read(line)?.fields['grounding.country'], undefined)
  for (const status of [{ ambiguous: true }, { uncertain: true }, { caution: 'a namesake' }, { year: 2011 }])
    assert.equal(read(shoreDoc(), status)?.fields['grounding.country'], undefined)
})

test('the same investigation can withdraw and later restore its own authority. An outage, an unrelated notice or an edited footer cannot', async (t) => {
  const { articles, start, brief, call, owner, n, awards, verify, db } = await environment(t)
  const a = await start('official', { key })
  articles.set(api, () => Response.json(shoreDoc()))
  const receipt = await a.file(urlBody)
  assert.equal(receipt.counted, true)
  const initial = awards()
  const auth = await owner(67)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const compare = async (doc, want, n) => {
    now += 7 * 3600000
    db.exec('UPDATE web_sessions SET expires=' + (now + 99999999))
    articles.set(api, () => Response.json(doc))
    const result = await call('campaign/check', auth, { id: receipt.id })
    assert.equal(result.result, want)
    const record = await brief(key)
    assert.equal(record.checked, n)
    assert.deepEqual(awards(), n ? initial : [])
    assert.equal(record.fields.length > 0, !!n)
    verify()
  }
  const withdrawn = {
    explanation: 'The publisher has replaced this investigation.',
    withdrawn_at: '2024-03-05T12:00:00+00:00',
  }
  const report = { ...shoreDoc(), withdrawn_notice: withdrawn }
  await compare({ ...report, base_path: '/maib-reports/another-document' }, 'inconclusive', 1)
  await compare({ ...report, links: {} }, 'inconclusive', 1)
  await compare({ ...report, withdrawn_notice: { ...withdrawn, withdrawn_at: 'unknown' } }, 'inconclusive', 1)
  await compare({ ...report, withdrawn_notice: { ...withdrawn, explanation: '' } }, 'inconclusive', 1)
  await compare({ ...shoreDoc(), public_updated_at: '2026-03-05T12:00:00+00:00' }, 'same', 1)
  await compare(report, 'withdrawn', 0)
  const held = await brief(key)
  assert.equal(held.citations[0].recheck.hold, 'withdrawn')
  const history = await call('campaign/me', a.auth, {})
  assert.equal(history.notes[0].paused, 'withdrawn')
  assert.equal(history.notes[0].claims, undefined)
  await compare({ ...shoreDoc(), details: {} }, 'inconclusive', 0)
  await compare(shoreDoc(), 'same', 1)
  assert.equal(n('campaign_rechecks'), 8)
  assert.equal(n('campaign_reopening'), 0)
})
