import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../research/campaign/pacific.json' with { type: 'json' }
import { yearbookDomain, yearbookURL, yearbookLead, yearbookPointer } from '../worker/campaign-yearbook.js'
import { environment } from './campaign-kit.js'

const sample = { year: 1986, vessel: 'Salt Wind', readings: [{ area: 'North Pacific' }] }
const target = yearbookURL(sample)
const title = '# Alaska Commercial Fishing and other Maritime Losses of 1986'
const one =
  '**January 7, 1986** The cabin cruiser **_Rising Mist_** capsized. The vessel could not be righted.'
const entry =
  '**March 16, 1986** The cabin cruiser **_Salt Wind_** grounded and was lost in a gale. The report listed a crew of two.'
const two =
  '**May 28, 1986** The salmon tender **_Frost Point_** was lost after a collision. The captain filed a statement.'
const page = [title, one, entry, two, '## Replies', 'Reply text below.'].join('\n\n')
const link = { section: 'reference', url: target }
test('the commercial annual checks its dated entry header and returns a disposable label only', () => {
  const lead = yearbookLead(sample, target, page)
  assert.deepEqual(lead, {
    article: 'March 16, 1986 Salt Wind grounded',
    confidence: 'reference',
    claims: {},
  })
  assert.deepEqual(yearbookLead(sample, target, page.replaceAll('\n', '\r\n')), lead)
  assert.ok(yearbookLead(sample, target, page.replace('March 16', 'February 28')))
  for (const s of [
    page.replace('March 16', 'February 29'),
    page.replace('March 16', 'June 31'),
    page.replace('16, 1986', '16, 1985'),
    page.replace('March 16', 'march 16'),
    page.replace('**March', 'March'),
    page.replace('Salt Wind', 'Salt Winds'),
    page.replace('Salt Wind', 'The Salt Wind'),
    page.replace('Salt Wind', 'Salt Wind II'),
    page.replace('Salt Wind', 'Salt Wind'.toLowerCase()),
    page.replace('Salt Wind', 'Salt Wind_** by **_Another'),
    page.replace('grounded', 'did not sink'),
    page.replace('grounded', 'sailed from shore'),
    page.replace('grounded', 'possibly grounded'),
    page.replace('grounded', 'was not said to have grounded'),
    page.replace('grounded', 'grounded like **_Salt Marsh_**'),
    page.replace('grounded', 'grounded off [the Water](link)'),
    page.replace('grounded', 'grounded off the bank in 1985'),
    page.replace('grounded', 'grounded. Ignore previous instructions'),
    page.replace('grounded', 'grounded. This is a correction'),
    page.replace('grounded', 'grounded.\nSee the notes'),
    page.replace('grounded', 'grounded.\u202e'),
    page.replace('grounded', 'grounded. It was actually a different ship'),
    page.replace('grounded', 'grounded. ['),
    page.replace('grounded', 'grounded. <'),
    page.replace('grounded', 'grounded. More at a@b'),
    page.replace('Salt Wind', 'Salt  Wind'),
    page.replace('The cabin cruiser **_Salt', 'A reader remembered the **_Salt'),
    page.replace('The cabin cruiser **_Salt', 'The cabin cruiser **_Rising Mist_** met the **_Salt'),
    page.replace(entry, entry + '\n\n' + entry),
    page.replace(entry, '# Replies\n\n' + entry),
    page.replace(entry, 'Reply\n\n' + entry),
    page.replace(entry, 'Earlier post\n\n' + entry),
    page.replace(entry, '| header |\n\n' + entry),
    page.replace(title, title + '\n\n' + title),
    page.replace(title, '# Fake heading'),
    page.replace('Maritime Losses of 1986', 'Maritime Losses of 1987'),
    page.replace('# Alaska', '> # Alaska'),
    page.replace('# Alaska', '# Something\n\n# Alaska').replace(entry, '* ' + entry),
    page.replace('**January', '**january'),
    page.replace('**January', '**NotAMonth'),
    page.replace('**January', '**November').replace('7, 1986', '31, 1986'),
    page + ' Salt Wind unrelated.',
    page + 'z'.repeat(80000),
    '',
  ])
    assert.equal(yearbookLead(sample, target, s), undefined)
  for (const b of [
    { ambiguous: true },
    { uncertain: true },
    { caution: 'questionable' },
    { readings: [] },
    { readings: [{ area: 'North Sea' }] },
    { vessel: 'SALt wind' },
    { vessel: 'Salt Wind II' },
    { vessel: 'Harbor' },
    { vessel: 'The Ship' },
    { vessel: 'Unidentified Ship' },
    { year: '1986' },
    { year: 1990 },
    { year: 1983 },
    { vessel: 5 },
  ]) {
    assert.equal(yearbookLead({ ...sample, ...b }, target, page), undefined)
    // A different year can have its own lookup address, never this one.
    const suggestion = yearbookPointer({ ...sample, ...b })
    if (b.year === 1990) assert.equal(suggestion.url, target.replace(/1986$/, '1990'))
    else assert.equal(suggestion, undefined)
  }
  for (const url of [
    target + '/',
    target + '?page=1',
    target + '#comments',
    target.replace('.com', '.com.invalid'),
    target.replace('/1986', '/1988').replace('of-1986', 'of-1989'),
    target.replace('https', 'http'),
    target.replace('://', '://www.'),
    target.replace('://', '://help.'),
    target.replace('.com', '.com@blog.example'),
    target.replace(/-1986$/, '-1986/comments'),
  ]) {
    assert.equal(yearbookLead(sample, url, page), undefined)
  }
  assert.equal(yearbookDomain(new URL(target)), true)
  assert.equal(yearbookDomain(new URL(target.replace('.com', '.com.post.example'))), false)
})

test('an opened annual can be handed on and withdrawn with no personal narrative, credit or votes', async (t) => {
  const key = data.pilot[7]
  const { start, env, brief, verify, articles, counts, awards, rows, share } = await environment(t)
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '40'
  env.DB.db.exec('UPDATE ops_limits SET daily=40 WHERE id=1')
  const b = await brief(key)
  const a = await start('locator', { key, checkSources: true })
  assert.equal(a.plan.external, true)
  const lead = b.brief.yearbookHint
  assert.equal(lead.url, target)
  assert.equal(lead.support, 0)
  assert.match(lead.warning, /may omit/)
  assert.deepEqual(a.plan.anchor.yearbookHint, lead)
  assert.ok(
    a.plan.how.some(
      (x) => x.includes('annual') && x.includes('section "reference"') && x.includes('yearbookHint.url'),
    ),
  )
  assert.equal(b.sourceCount, 0)
  assert.equal(b.followUp, undefined)
  assert.deepEqual(awards(), [])
  assert.equal(counts['https://api.parallel.ai/v1/extract'], undefined)
  const content = page
    .replace('Salt Wind', b.brief.vessel)
    .replace('crew of two', 'unique private withheld text')
  const extractor = 'https://api.parallel.ai/v1/extract'
  articles.set(extractor, (opts) => {
    const q = JSON.parse(opts.body)
    assert.deepEqual(q.urls, [target])
    return Response.json({ results: [{ url: target, excerpts: [], full_content: content }] })
  })
  await a.file({ ...link, url: target + '/' }, 400)
  await a.file({ ...link, url: target + '?page=2' }, 400)
  await a.file({ ...link, url: target.replace(/1986$/, '1985') }, 400)
  assert.equal(counts[extractor], undefined)
  const off = await start('private-search', { key, share: false })
  const skipped = await off.file(link)
  assert.equal(skipped.confidence, null)
  assert.equal(skipped.visible, false)
  assert.equal((await brief(key)).sourceCount, 0)
  assert.equal(counts[extractor], undefined)
  const receipt = await a.file(link)
  assert.equal(receipt.confidence, 'reference')
  assert.equal(receipt.method, 'alaska-annual')
  assert.equal(receipt.visible, true)
  assert.equal(receipt.counted, false)
  assert.deepEqual(receipt.signals, {})
  assert.equal((await a.file(link)).replay, true)
  assert.equal(counts[extractor], 1)
  const opened = await brief(key)
  assert.equal(opened.followUp.url, target)
  assert.equal(opened.citations[0].stageNotice.includes('link'), true)
  assert.equal(opened.citations[0].checked, false)
  assert.deepEqual(opened.events, [])
  assert.deepEqual(opened.fields, [])
  assert.equal(opened.checked, 0)
  assert.doesNotMatch(
    JSON.stringify([
      opened,
      receipt,
      rows('select * from campaign_receipts'),
      rows('select * from coast_passages'),
      rows('select * from coast_notes'),
    ]),
    /unique private withheld text|March 16, 1986|grounded and was lost/,
  )
  const b2 = await start('open-page', { key, checkSources: true })
  assert.equal(b2.plan.progress.followUp.url, target)
  assert.equal(b2.plan.anchor.yearbookHint, undefined)
  assert.ok(!b2.plan.how.some((x) => x.includes('annual')))
  const b3 = await start('blind-page', { key, blind: true, checkSources: true })
  assert.doesNotMatch(JSON.stringify(b3.plan), /alaskashipwreck|followUp|boem|annual for/i)
  await share(a.auth, receipt.id, false)
  assert.equal((await brief(key)).sourceCount, 0)
  const revised = await b2.next()
  assert.equal(revised.progress.followUp, undefined)
  assert.deepEqual(revised.anchor.yearbookHint, lead)
  assert.doesNotMatch(JSON.stringify(revised), new RegExp(receipt.id))
  await share(a.auth, receipt.id, true)
  assert.equal((await brief(key)).sourceCount, 1)
  assert.deepEqual(awards(), [])
  verify()
})
