import assert from 'node:assert/strict'

export async function campaignSmoke(get, reader) {
  const key = 'gap-priscilla-2018-8323bfdf2f1e'
  const info = '/api/campaign/brief?key=' + key
  const open = '/api/campaign/queue?limit=3'
  const record = '/campaign/' + key
  for (const path of [info, open, record, '/api/opportunities/' + key]) await get(path, {}, 401)
  const html = await (await get(record, reader)).text()
  assert.match(html, /campaign\.js/)
  const queue = await (await get(open, reader)).json()
  assert.equal(queue.questions.length, 3)
  assert.equal(new Set(queue.questions.map((x) => x.key)).size, 3)
  const b = await (await get(info, reader)).json()
  assert.equal(b.id, key)
  assert.equal(b.checks, false)
  assert.equal(b.brief.vessel, 'Priscilla')
  assert.equal(b.brief.year, 2018)
  assert.equal(
    b.brief.existing.filter((r) => r.collection === 'maib' && r.basis === 'report_candidate').length,
    1,
  )
  const src = b.brief.existing.find((c) => c.collection === 'maib')
  assert.match(src.url, /^https:\/\/www\.gov\.uk\/maib-reports\/grounding-of-general-cargo-vessel-priscilla$/)
  const job = (await (await get('/api/opportunities/' + key, reader)).json()).opportunity
  assert.equal(job.known.sources, b.brief.library)
  assert.equal(job.known.citations.find((c) => c.id === src.id).url, src.url)
  const custom = await (await get('/api/campaign/brief?slug=' + b.brief.slug, reader)).json()
  assert.equal(custom.id, key)
  assert.equal(custom.revision, b.revision)
  assert.deepEqual(custom.citations, b.citations)
  console.log('Library, deck, record links, first-party source and private checks passed')
}
