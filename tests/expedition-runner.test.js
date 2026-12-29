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
  const post = connection(
    grant,
    origin,
    signal,
    async (url, init) => {
      assert.equal(init.redirect, 'manual')
      assert.equal(init.headers.authorization, 'Bearer ' + grant)
      assert(!url.includes(grant) && !init.body.includes(grant))
      calls.push([url, init.body])
      if (calls.length === 1) throw Error('timeout')
      return Response.json({ ok: true })
    },
    async () => {},
  )
  await assert.rejects(post('../evil'))
  await assert.rejects(post('notes', { reasoning: grant }))
  assert.deepEqual(await post('notes', attempt), { ok: true })
  assert.deepEqual(calls[0], calls[1])
  for (const status of [302, 401, 403, 429, 500]) {
    let n = 0
    const denied = connection(
      grant,
      origin,
      signal,
      async () => {
        n++
        return new Response('', { status })
      },
      async (ms) => assert.equal(ms, status === 429 ? 60000 : 2000),
    )
    await assert.rejects(denied('next'), (e) => e.status === status)
    assert.equal(n, [429, 500].includes(status) ? 2 : 1)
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

test('transient pulse and uncertain writes retry identical bytes once, respecting Retry-After', async () => {
  for (const path of ['coast/pulse', 'next', 'notes', 'report']) {
    const attempts = []
    const waits = []
    const post = connection(
      grant,
      origin,
      signal,
      async (url, { body }) => {
        attempts.push(body)
        if (attempts.length === 1) return new Response('', { status: 503, headers: { 'Retry-After': '4' } })
        return Response.json({ ok: true })
      },
      async (ms) => waits.push(ms),
    )
    assert.deepEqual(await post(path, attempt), { ok: true })
    assert.deepEqual(waits, [4000])
    assert.equal(attempts[0], attempts[1])
  }
})

test(
  'an in-flight heartbeat is cancelled before close and a revoked grant cannot file',
  { timeout: 2500 },
  async () => {
    for (const revoked of [false, true]) {
      const monitor = Promise.withResolvers()
      const calls = []
      let cancelled = false
      const result = runExpedition({
        signal,
        turns: 1,
        pulseMs: 5,
        log: () => {},
        work: async ({ signal }) => {
          await monitor.promise
          if (revoked)
            await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
          return [attempt]
        },
        post: async (path, b, stop) => {
          calls.push(path)
          if (path === 'next') return task
          if (path === 'coast/pulse') {
            monitor.resolve()
            if (revoked) throw Object.assign(Error('revoked'), { status: 401 })
            await new Promise((resolve) => stop.addEventListener('abort', resolve, { once: true }))
            cancelled = true
            throw Error('stale pulse')
          }
          if (path === 'notes') return { reportBody: { outcome: 'covered', gap: 'identity' } }
          assert(cancelled)
        },
      })
      if (revoked) await assert.rejects(result, /revoked/)
      else await result
      assert.deepEqual(calls, revoked ? ['next', 'coast/pulse'] : ['next', 'coast/pulse', 'notes', 'report'])
    }
  },
)

test('local recovery preserves caps, fingerprints and counts without storing grant or evidence', async (t) => {
  const { recover } = await import('../research/expeditions/checkpoint.mjs')
  const { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(tmpdir() + '/ship-test-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const until = Date.now() + 500000
  const server = { expedition: 'b'.repeat(64), completed: 0, assignment: 'abc', deadline: until + 500000 }
  const reports = []
  const post = async (path, b) => {
    if (path === 'coast/pulse') return server
    if (path === 'next') return task
    if (path === 'notes') {
      server.reportBody = { assignment: 'abc', outcome: 'partial', gap: b.gap }
      return { reportBody: server.reportBody }
    }
    reports.push(b)
    if (reports.length === 1) throw Error('offline')
    server.completed++
    server.reportBody = null
  }
  const start = await recover(post, { until, tokens: 100, turns: 2 }, dir)
  await assert.rejects(
    runExpedition({
      ...start,
      signal,
      post,
      log: () => {},
      work: async ({ onEvent }) => {
        onEvent({ usage: { input_tokens: 32, output_tokens: 5 } })
        return [
          {
            ...attempt,
            outcome: 'partial',
            url: 'https://www.history.navy.mil/',
            excerpt: 'Sensitive passage',
          },
        ]
      },
    }),
    /offline/,
  )
  const resume = await recover(post, { until: until + 10000, tokens: 200, turns: 5 }, dir)
  assert.deepEqual(reports[0], reports[1])
  assert.equal(resume.until, until)
  assert.equal(resume.tokens, 100)
  assert.equal(resume.turns, 2)
  assert.equal(resume.progress.used, 37)
  assert.equal(resume.progress.completed, 1)
  assert(resume.progress.seen.length)
  await recover(post, {}, dir)
  assert.equal(reports.length, 2)
  const file = dir + '/' + readdirSync(dir)[0]
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.doesNotMatch(readFileSync(file, 'utf8'), /els_|navy|Sensitive|press/)
})

test('a readable page suppresses later blocked repeats but distinct query pages survive', async () => {
  const notes = []
  const url = 'https://www.history.navy.mil/page'
  const post = async (path, body) => {
    if (path === 'next') return task
    if (path === 'notes') {
      notes.push(body)
      return { reportBody: { outcome: body.outcome, gap: body.gap } }
    }
  }
  const read = {
    ...attempt,
    outcome: 'partial',
    url,
    excerpt: 'An original passage naming the vessel and nearby place.',
  }
  await runExpedition({
    signal,
    turns: 1,
    post,
    log: () => {},
    work: async () => [read, { ...attempt, outcome: 'inaccessible', url }, { ...read, url: url + '?page=3' }],
  })
  assert.deepEqual(
    notes.map((n) => n.url),
    [url, url + '?page=3'],
  )
})

test('supervisor pauses paid work on sustained failure, reconciles and fails closed on revocation', async (t) => {
  const { supervise } = await import('../research/expeditions/checkpoint.mjs')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(tmpdir() + '/recovery-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const status of [200, 401, 503]) {
    const waits = [],
      paths = []
    let readers = 0
    const post = connection(
      grant,
      origin,
      signal,
      async (url) => {
        const path = url.split('/api/')[1]
        paths.push(path)
        if (paths.length <= 2) return new Response('', { status: 503 })
        if (status !== 200) return new Response('', { status })
        if (path === 'coast/pulse')
          return Response.json({ expedition: 'e'.repeat(64), deadline: task.deadline, completed: 0 })
        if (path === 'next') return Response.json(task)
        return Response.json({
          reportBody: { assignment: task.assignment, outcome: 'covered', gap: 'identity' },
        })
      },
      async () => {},
    )
    const result = supervise(
      {
        signal,
        post,
        work: async () => {
          readers++
          return [attempt]
        },
        log: () => {},
        turns: 1,
      },
      dir,
      async (ms) => waits.push(ms),
    )
    if (status === 200) await result
    else await assert.rejects(result, (e) => e.status === status)
    assert.equal(readers, status === 200 ? 1 : 0)
    assert.deepEqual(waits, status === 503 ? [60000, 120000, 240000, 480000] : [60000])
    if (status !== 200) assert(paths.every((p) => p === 'coast/pulse'))
  }
})
