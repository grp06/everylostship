import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, first, paper, quote, journal, second, estimate, alternative } from './campaign-kit.js'
import { articleBlocks, attributionAt, providerBlocks, publisherBlocks } from '../worker/campaign-context.js'

const host = 'rare-library.test'
const href = 'https://www.' + host + '/collection?private=secret#signed'
const museum = '<a href="' + href + '">archive</a>'
const block = (a, b) => a + '</p><p>' + b
const html = (a, b) => '<main><p>' + block(a, b) + '</p></main>'

test('credit for the wording is different from a picture, a bibliography or a suggested place to look', () => {
  for (const label of [
    'According to the hearing transcript.',
    'Our account is based on the register.',
    'Data from county records.',
    'As reported by the local museum.',
    'This entry relies on the state library.',
  ]) {
    for (const body of [publisherBlocks(html(first, label)), providerBlocks(first + '\n\n' + label)]) {
      assert.equal(attributionAt(articleBlocks(body), 0).attributed, true, label)
    }
  }
  assert.equal(
    attributionAt(articleBlocks(providerBlocks('### Based on the press dispatch\n\n' + first)), 1).attributed,
    true,
  )
  for (const hint of [
    'Photograph according to city records.',
    'Further reading at the library.',
    'Research notes available.',
    'Photo based on the local register.',
  ]) {
    assert.deepEqual(attributionAt(articleBlocks([first, hint]), 0), { links: [] }, hint)
  }
  const links = (page) => attributionAt(articleBlocks(page), 0).links
  assert.deepEqual(links(providerBlocks(first + '\n\nReferences: [Archive](' + href + ')')), [host])
  assert.deepEqual(
    links(providerBlocks(first + '\n\n### External websites\n\n- [Institution](' + href + ')')),
    [host],
  )
  assert.deepEqual(
    links(providerBlocks(first + '\n\n### Related videos\n\n- [Institution](' + href + ')')),
    [],
  )
  assert.deepEqual(links(providerBlocks(first + '\n\n### See also\n\n- [Archive](' + href + ')')), [])
  assert.deepEqual(
    links(
      publisherBlocks(
        html(first, '</p><section><h2>External websites</h2><ul><li>' + museum + '</li></ul></section><p>'),
      ),
    ),
    [],
  )
  assert.deepEqual(links(publisherBlocks(html(first, 'Photo by the ' + museum))), [])
  assert.deepEqual(links(publisherBlocks(html(first, museum.replace(href, 'https://x.com/public')))), [])
  assert.deepEqual(links(publisherBlocks(html(first, museum.replace(href, 'https://user:pass@' + host)))), [])
  assert.deepEqual(
    links(publisherBlocks(html(first, museum.replace(href, 'https://' + host + '@x.com')))),
    [],
  )
  assert.deepEqual(links(publisherBlocks(html(first, museum.replace(href, 'http://127.0.0.1/')))), [])
  assert.deepEqual(
    links(publisherBlocks('<main><p>' + first + '</p><nav><p>Search ' + museum + '</p></nav></main>')),
    [],
  )
  assert.deepEqual(links(publisherBlocks(html(first, museum.repeat(32)))), [host])
  const many = Array.from({ length: 87 }, (_, i) => museum.replace(host, 'h' + i + '.collection.net')).join(
    ' ',
  )
  assert.equal(links(publisherBlocks(html(first, many))).length, 16)
  assert.equal(
    links(
      providerBlocks(
        first + '\n\nArchive ' + many.replaceAll(/<a href="([^"]+)">archive<\/a>/g, '[archive]($1)'),
      ),
    ).length,
    16,
  )
})

test('an unsupported declaration of originality never overrules a credit printed by the publisher', async (t) => {
  const { start, brief, articles, awards, rows, verify } = await environment(t)
  articles.set(paper, block(first, 'Our account is based on the library transcript.'))
  const x = await (await start(1)).file(quote())
  assert.equal(x.counted, false)
  assert.equal(x.confidence, 'candidate')
  assert.equal(x.credit, null)
  assert.deepEqual(x.signals, {})
  assert.match(x.guidance, /original account/)
  const a = await brief()
  assert.equal(a.checked, 0)
  assert.equal(a.outstanding, 'original account')
  assert.deepEqual(a.citations[0].claims, {})
  assert.equal(a.citations[0].creditNotice, 'attributed')
  assert.equal(a.citations[0].canCheck, undefined)
  assert.equal(rows('SELECT series FROM campaign_receipts WHERE note=?', x.id)[0].series, null)
  assert.deepEqual(awards(), [])
  assert.equal((await (await start(2)).file(quote(journal, second))).counted, true)
  assert.equal((await brief()).backed, false)
  assert.equal(awards().length, 1)
  verify()
})

test('advice on a shared website requires two live sources, never discloses destination or influences a blind task', async (t) => {
  const { start, brief, share, articles, awards, call, rows, counts, verify, owner } = await environment(t)
  articles.set(paper, block(first, 'Browse the ' + museum + '.'))
  articles.set(
    journal,
    block(
      second,
      'Compare this ' +
        museum.replace('www.', '').replace('/collection?private=secret#signed', '/register') +
        '.',
    ),
  )
  const a = await start(1),
    x = await a.file(quote())
  const b = await start(2, { share: false }),
    y = await b.file(quote(journal, second))
  const warning = async (count) => {
    const r = await brief()
    assert.equal(r.citations.filter((c) => c.creditNotice === 'shared reference').length, count)
    assert.equal(r.precautions.filter((p) => p.type === 'shared reference').length, count ? 1 : 0)
    return r
  }
  await warning(0)
  assert.ok(!JSON.stringify((await start(3)).plan).includes('shared reference'))
  await share(b.auth, y.id, true)
  const record = await warning(2)
  assert.equal(record.outstanding, 'original account')
  assert.equal(record.checked, 2)
  assert.equal(record.backed, true)
  assert.equal(awards().length, 2)
  const plan = (await start(4)).plan
  assert.ok(plan.progress.precautions.some((p) => p.type === 'shared reference'))
  assert.match(JSON.stringify(plan), /separately created contemporary record/)
  const blind = (await start(5, { blind: true })).plan
  assert.equal(blind.progress, undefined)
  assert.doesNotMatch(JSON.stringify(blind), /shared reference|separately created contemporary record/)
  const priv = JSON.parse(rows('select private_json from coast_notes where id=?', x.id)[0].private_json)
  assert.equal(priv.roots.length, 2)
  assert.ok(priv.roots.every((k) => /^[a-f0-9]{64}$/.test(k)))
  const mine = await call('campaign/me', a.auth, {})
  const coast = await call('coast/me', a.auth, {})
  for (const data of [x, y, mine, plan, record, blind, priv, coast, await call('community/activity')]) {
    assert.ok(!JSON.stringify(data).includes(host))
    assert.ok(!JSON.stringify(data).includes('private=secret'))
    if (data !== priv) {
      assert.ok(!JSON.stringify(data).includes(priv.roots[1]))
      assert.ok(!JSON.stringify(data).includes('"roots":'))
    }
  }
  assert.equal(counts[href], undefined)
  await share(a.auth, x.id, false)
  await warning(0)
  assert.equal(awards().length, 1)
  await share(a.auth, x.id, true)
  await warning(2)
  articles.set(journal, alternative)
  const user = await owner(6)
  assert.equal((await call('campaign/check', user, { id: y.id })).result, 'changed')
  await warning(0)
  assert.equal(awards().length, 1)
  verify()
})
test('only an explicit statement crediting this exact account can pause a previously original vote and a clean restoration can return it', async (t) => {
  const { start, brief, articles, awards, call, rows, owner, db, verify } = await environment(t)
  const a = await start(1),
    x = await a.file(quote())
  await (await start(2)).file(quote(journal, second))
  assert.equal((await brief()).backed, true)
  const reader = await owner(8)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const observe = async (text, expected, n) => {
    articles.set(paper, text)
    now += 8 * 60 * 60 * 1000
    db.exec('UPDATE web_sessions SET expires=' + (now + 9999999))
    assert.equal((await call('campaign/check', reader, { id: x.id })).result, expected)
    assert.equal((await brief()).checked, n)
    assert.equal((await brief()).backed, n === 2)
    assert.equal(awards().length, n)
    verify()
  }
  await observe(block(first, 'Further reading at the ' + museum + '.'), 'same', 2)
  const credit = 'This account is based on the local museum register.'
  await observe(block(first, credit.replace('the local', 'another')), 'inconclusive', 2)
  await observe(block(first, 'Photo based on a county register.'), 'same', 2)
  await observe(block(first, 'This account is based on another ship.'), 'inconclusive', 2)
  await observe(
    block(first, 'A critic says this account is based on the local library register.'),
    'inconclusive',
    2,
  )
  await observe(block(first, credit), 'changed', 1)
  const c = (await brief()).citations.find((c) => c.id === x.id)
  assert.equal(c.status, 'source changed')
  assert.deepEqual(c.claims, {})
  assert.equal(rows('select reader from campaign_rechecks order by seq desc limit 1')[0].reader, 3)
  await observe(block(first, 'This summary is based on the current archive.'), 'inconclusive', 1)
  await observe(first, 'same', 2)
})
test('a link to the other publisher is worth following even when the other article has no outbound links', async (t) => {
  const { start, brief, articles, share, verify } = await environment(t)
  const a = await start(1),
    x = await a.file(quote())
  articles.set(journal, block(second, 'Check the <a href="' + paper + '">register</a>.'))
  await (await start(2)).file(quote(journal, second))
  const notices = async () =>
    (await brief()).citations.filter((c) => c.creditNotice === 'shared reference').length
  assert.equal(await notices(), 2)
  await share(a.auth, x.id, false)
  assert.equal(await notices(), 0)
  verify()
})
