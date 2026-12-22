import assert from 'node:assert/strict'

// Synthetic sources intercepted by both the Node and workerd harnesses.
export const initial = {
  kind: 'fact',
  craft: 'barge',
  event: 'grounding',
  retry: 'initial-1',
  gap: 'outcome',
  url: 'https://www.thegazette.co.uk/notice/13201',
  page: 'Item 1',
  excerpt: 'At Cocoa Beach on 14 October 2012 the barge named Winter Finch ran aground.',
  reasoning: 'Private draft from a synthetic voyage.',
}
export const recovery = {
  ...initial,
  retry: 'recovery-1',
  event: 'recovery',
  gap: 'independent',
  url: 'https://www.courtlistener.com/opinion/13202/recovery/',
  excerpt: 'Crews refloated a barge called Winter Finch, October 16, 2012 at Cocoa Beach.',
}
export const link = (left, right) => ({
  kind: 'link',
  left,
  right,
  relation: 'follow_up',
  retry: 'follow-up-1',
  reasoning: 'The timeline and names suggest a later recovery.',
  caveat: 'There could be a second vessel of this name.',
  gap: 'namesake',
})
export const area = { place: 'cocoa-beach', question: 'cb-barge' }
export const book = '/api/coast/book?place=cocoa-beach'
export const documents = new Map([initial, recovery].map((x) => [x.url, x.excerpt]))

export function client(dispatch) {
  return async (path, key, body, expected = 200) => {
    const res = await dispatch(
      'https://everylostship.com' + path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(key ? { authorization: 'Bearer ' + key } : {}),
            },
            body: JSON.stringify(body),
          },
    )
    const d = await res.json()
    assert.equal(res.status, expected, path + ' ' + JSON.stringify(d))
    assert.match(res.headers.get('cache-control'), /no-store/)
    return d
  }
}

export async function owner(call, options = {}, person = null) {
  const key = person || (await call('/api/join', null, {}, 201)).key
  const session = await call('/api/coast/start', key, { ...area, ...options }, 201)
  const brief = await call('/api/next', session.key, {})
  return {
    key,
    session,
    brief,
    save: (note, status) =>
      call('/api/notes', session.key, { assignment: brief.assignment, ...note }, status),
    close: (outcome = 'found', status) =>
      call('/api/report', session.key, { assignment: brief.assignment, outcome, gap: 'independent' }, status),
    share: (id, share = true, status) => call('/api/coast/share', key, { id, share }, status),
    log: () => call('/api/coast/me', key, {}),
  }
}

export async function handoff(call, verify) {
  assert.deepEqual(
    (await call('/api/coast/places?q=Cocoa%20Beach%2C%20FL')).places.map((p) => p.id),
    ['cocoa-beach'],
  )
  const a = await owner(call)
  await verify(a.key, 401)
  assert.equal(a.brief.notes.length, 0)
  const saved = await a.save(initial)
  assert.equal(saved.state, 'matched')
  assert.equal(saved.posted, false)
  const closed = await a.close()
  assert.deepEqual(await a.close(), closed)
  assert.deepEqual(await a.save(initial), saved)
  await a.save(recovery, 409)
  assert.equal((await call('/api/next', a.session.key, {})).done, true)
  assert.equal((await call(book)).notes.length, 0)
  assert.equal((await a.share(saved.id)).posted, true)
  const b = await owner(call, { mode: 'extend', share: true })
  await verify(b.key, 402)
  assert.equal(b.brief.notes[0].id, saved.id)
  assert.match(b.brief.nextTest, /removal/)
  assert.equal(b.brief.notes[0].event_date, '2012-10-14')
  assert.equal(b.brief.notes[0].name, 'Winter Finch')
  assert.doesNotMatch(JSON.stringify(b.brief), /Private draft|ran aground|private_json|els_[pa]_|reasoning/)
  const end = await b.save(recovery)
  const edge = await b.save(link(saved.id, end.id))
  assert.equal(edge.state, 'comparison')
  assert.equal(edge.posted, true)
  await b.close()
  const notebook = await call(book)
  assert.equal(notebook.notes.length, 3)
  assert.equal(notebook.notes[0].lhs, saved.id)
  assert.equal((await call(book + '&since=' + notebook.revision)).unchanged, true)
  assert.deepEqual((await call('/api/coast/book?place=brevard')).notes, notebook.notes)
  assert.equal((await call('/api/coast/book?place=cocoa')).notes.length, 0)
  assert.equal((await call('/api/coast/book?place=port-canaveral')).notes.length, 0)
  for (const researcher of [a, b]) {
    const log = await researcher.log()
    assert.equal(log.points, 3)
    assert.equal(log.credit.find((x) => x.reason === 'handoff').via, edge.id)
  }
  await b.share(saved.id, false, 404)
  await a.share(saved.id, false)
  const after = await call(book + '&since=' + notebook.revision)
  assert.deepEqual(
    after.notes.map((n) => n.id),
    [end.id],
  )
  assert.equal((await a.log()).points, 0)
  assert.equal((await b.log()).points, 1)
  await a.share(saved.id)
  const record = await call('/api/coast/record?question=cb-barge')
  assert.equal(record.counts.contributions, 3)
  assert.equal(record.counts.contributors, 2)
  assert.equal(record.claims[0].value, '2012-10-14')
  assert.ok(record.history.find((row) => row.id === edge.id).predecessor)
  assert.deepEqual(await call('/api/coast/record', b.session.key, {}), record)
  assert.equal((await b.log()).points, 3)
  assert.equal((await call('/api/board')).totals.reports, 0)
}

export async function hypothesisFlow(call, verify, sources) {
  const a = await owner(call, { share: true }),
    h = await owner(call, { share: true }),
    b = await owner(call, { share: true })
  await verify(a.key, 1)
  await verify(h.key, 2)
  await verify(b.key, 3)
  const root = await a.save(initial)
  const url =
    'https://www.usatoday.com/story/news/2019/09/04/weird-things-washed-ashore-florida-beaches/2206120001'
  const excerpt = 'In October 2012 a barge was removed from the shoreline near Cocoa Beach.'
  sources.set(url, excerpt)
  const weak = await h.save({ ...recovery, url, excerpt })
  const hypothesis = await h.save(link(root.id, weak.id))
  assert.equal(hypothesis.state, 'proposed')
  assert.equal((await h.log()).points, 0)
  const strong = await b.save(recovery)
  const result = await b.save({ ...link(root.id, strong.id), tests: hypothesis.id })
  assert.equal(result.state, 'comparison')
  assert.equal((await h.log()).points, 3)
  const snapshot = await call(book)
  assert.equal(snapshot.notes[0].tests, hypothesis.id)
  assert.equal(snapshot.progress.find((p) => p.question === area.question).advanced, 1)
  for (const reader of [a, h, b]) assert.equal((await reader.log()).points, 3)
  await Promise.all([a.close(), h.close(), b.close()])
  return { a, b, h, weak, hypothesis, root, result }
}
