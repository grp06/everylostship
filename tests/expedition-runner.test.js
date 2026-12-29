import test from 'node:test'
import assert from 'node:assert/strict'
import { connection, runExpedition } from '../research/expeditions/runner.mjs'
import { saveNotes, report } from '../research/expeditions/file.mjs'

const grant = 'els_a_' + 'a'.repeat(32)
const origin = 'https://everylostship.com'
const signal = new AbortController().signal
const task = {
  assignment: 'abc',
  deadline: Date.now() + 3600000,
  scope: { lat: 20 },
  opportunity: {
    number: 1,
    method: 'Newspapers',
    pace: 'maximum',
    range: 'local',
    parallelSearches: 5,
  },
}
const attempt = {
  kind: 'attempt',
  outcome: 'covered',
  gap: 'identity',
  reasoning: 'No named vessel in the press.',
}

test('runner keeps the key out of requests to other sites, bodies and retries', async () => {
  assert.throws(() => connection(grant, origin + '.invalid', signal))
  const calls = []
  const post = connection(grant, origin, signal, async (url, init) => {
    assert.equal(init.redirect, 'manual')
    assert.equal(init.headers.authorization, 'Bearer ' + grant)
    assert(!url.includes(grant) && !init.body.includes(grant))
    calls.push([url, init.body])
    if (calls.length === 1) throw Error('timeout')
    return Response.json({ ok: true })
  })
  await assert.rejects(post('../evil'))
  await assert.rejects(post('notes', { reasoning: grant }))
  assert.deepEqual(await post('notes', attempt), { ok: true })
  assert.deepEqual(calls[0], calls[1])
  for (const status of [302, 401, 403, 429, 500]) {
    let n = 0
    const denied = connection(grant, origin, signal, async () => {
      n++
      return new Response('', { status })
    })
    await assert.rejects(denied('next'), (e) => e.status === status)
    assert.equal(n, 1)
  }
})
test('runner retries invalid facts privately, keeps valid evidence and closes with the strongest receipt', async () => {
  const bodies = []
  const post = async (path, b) => {
    bodies.push([path, b])
    if (b.event === 'bad') throw Object.assign(Error(), { status: 400 })
    return {
      reportBody: {
        assignment: task.assignment,
        gap: b.gap,
        outcome: b.kind === 'fact' ? 'found' : 'partial',
      },
    }
  }
  const fact = {
    ...attempt,
    kind: 'fact',
    url: 'https://www.thegazette.co.uk/notice/13201',
    page: '1',
    excerpt: 'Original source quotation on the record.',
    event: 'grounding',
    craft: 'ship',
    share: true,
  }
  await report(post, await saveNotes(post, task, [{ ...fact, event: 'bad' }, fact, attempt]))
  assert.equal(bodies[1][1].kind, 'attempt')
  assert.equal(bodies[1][1].outcome, 'partial')
  assert.equal(bodies[1][1].url, fact.url)
  assert(!bodies[2][1].share)
  assert.deepEqual(bodies.at(-1), ['report', { assignment: 'abc', gap: 'identity', outcome: 'found' }])
  await assert.rejects(
    saveNotes(
      async () => {
        throw Object.assign(Error(), { status: 403 })
      },
      task,
      [fact],
    ),
  )
})
test('only maximum can delegate. Deduplicate notes and honor the local token ceiling between assignments', async () => {
  const calls = []
  let workers = 0
  const post = async (path, b) => {
    calls.push(path)
    if (path === 'next') return task
    if (path === 'notes') return { reportBody: { outcome: 'covered', gap: 'identity' } }
    return {}
  }
  const work = async ({ task: t, onEvent }) => {
    assert(!t.scope && !t.assignment)
    assert(t.track)
    workers++
    onEvent({ usage: { input_tokens: 6, output_tokens: 4 } })
    return [attempt]
  }
  const opts = { post, work, agents: 2, tokens: 15, turns: 2, signal, log: () => {} }
  await runExpedition(opts)
  assert.equal(workers, 2)
  assert.deepEqual(calls, ['next', 'notes', 'report'])
  await assert.rejects(
    runExpedition({ ...opts, post: async () => ({ ...task, opportunity: { pace: 'standard' } }) }),
    /Maximum/,
  )
})
test('deadlines, revocation and empty CLI results cannot file invented notes', async () => {
  for (const remaining of [1, 1000000]) {
    const calls = []
    const worker = runExpedition({
      signal,
      log: () => {},
      work: async () => [],
      post: async (p) => {
        calls.push(p)
        return { ...task, deadline: Date.now() + remaining }
      },
    })
    if (remaining === 1) assert.match(await worker, /Too little time/)
    else await assert.rejects(worker, /No research/)
    assert.deepEqual(calls, ['next'])
  }
})

test('another copy of the same passage is coverage, not another lead', async () => {
  const saved = []
  let index = 0
  const post = async (path, body) => {
    if (path === 'next') return task
    if (path === 'notes') {
      saved.push(body)
      return { reportBody: { outcome: body.outcome, gap: body.gap } }
    }
  }
  await runExpedition({
    signal,
    post,
    turns: 2,
    log: () => {},
    work: async () => [
      {
        ...attempt,
        outcome: 'partial',
        page: '1',
        url: 'https://example.org/history/#page' + index,
        excerpt: index++ ? 'The Ship was lost!' : 'The ship was lost',
      },
    ],
  })
  assert.deepEqual(
    saved.map((n) => n.outcome),
    ['partial', 'covered'],
  )
  assert.equal(saved[1].url, undefined)
})

test(
  'save while a second reader is still working and close once after it fails',
  { timeout: 2000 },
  async () => {
    const calls = []
    const firstSaved = Promise.withResolvers()
    await runExpedition({
      signal,
      turns: 1,
      agents: 2,
      log: () => {},
      post: async (path, b) => {
        calls.push(path)
        if (path === 'next') return task
        if (path === 'notes') {
          firstSaved.resolve()
          return { reportBody: { outcome: b.outcome, gap: b.gap } }
        }
      },
      work: async ({ task: t }) => {
        if (t.track.startsWith('Test')) return [attempt]
        await firstSaved.promise
        assert.deepEqual(calls, ['next', 'notes'])
        throw Error('Reader failed')
      },
    })
    assert.deepEqual(calls, ['next', 'notes', 'report'])
  },
)
