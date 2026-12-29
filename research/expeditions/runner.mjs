import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { research } from './cli.mjs'
import { saveNotes, report } from './file.mjs'

export function connection(key, origin, signal, request = fetch, pause = sleep) {
  if (
    !/^els_a_[0-9a-f]{32}$/.test(key) ||
    !['https://everylostship.com', 'https://www.everylostship.com'].includes(origin)
  ) {
    throw Error('Check the grant and original atlas hostname.')
  }
  return async (path, data = {}, stop = signal) => {
    const active = AbortSignal.any([signal, stop])
    if (!['next', 'coast/pulse', 'coast/archive', 'notes', 'report'].includes(path))
      throw Error('Unexpected project path.')
    const body = JSON.stringify(data)
    if (/els_[ap]_/i.test(body)) throw Error('Credential in payload.')
    for (let attempt = 0; attempt < 2; attempt++) {
      active.throwIfAborted()
      let res
      try {
        res = await request(origin + '/api/' + path, {
          method: 'POST',
          redirect: 'manual',
          body,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          signal: AbortSignal.any([active, AbortSignal.timeout(20000)]),
        })
        if (res.ok) return await res.json()
      } catch {
        active.throwIfAborted()
        if (!attempt && path !== 'coast/archive') {
          await pause(1500, undefined, { signal: active })
          continue
        }
        throw Object.assign(Error('Project connection interrupted.'), { transient: true })
      }
      if ([408, 429, 500, 502, 503, 504].includes(res.status)) {
        const after = res.headers.get('retry-after')
        const delay = Math.max(
          res.status === 429 ? 60000 : 2000,
          Number.isFinite(+after) ? +after * 1000 : Date.parse(after) - Date.now() || 0,
        )
        if (attempt || path === 'coast/archive' || delay > 120000)
          throw Object.assign(Error('Temporary project error.'), {
            transient: true,
            delay,
            status: res.status,
          })
        await pause(delay, undefined, { signal: active })
        continue
      }
      throw Object.assign(Error('Project returned HTTP ' + res.status), { status: res.status })
    }
  }
}

async function references(task, post) {
  const records = []
  if (!task.workflow?.archive || task.mode === 'blind') return records
  for (const { name, year } of task.opportunity.candidates.slice(0, 2)) {
    try {
      const { hits } = await post('coast/archive', {
        assignment: task.assignment,
        name,
        ...(Number.isInteger(year) && year >= 1500 ? { year } : {}),
      })
      records.push({
        name,
        hits: hits
          .filter((h) => !h.alreadyCited)
          .slice(0, 3)
          .map(({ url, locator }) => ({ url, locator })),
      })
    } catch (e) {
      if (![400, 409, 503].includes(e.status)) throw e
      break
    }
  }
  return records
}

function fingerprint(n) {
  const url = String(n.url || '')
    .split('#')[0]
    .replace(/\/+$/, '')
  const quote = String(n.excerpt || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  return createHash('sha256')
    .update(JSON.stringify([url, quote]))
    .digest('hex')
}

function tracks(task, n) {
  const paths = [
    'Test named candidates and original ship registers.',
    'Search contemporary local papers and rescue reports.',
    'Check alternate spellings, inquiries and later voyages.',
  ]
  if (n === 1) return ['']
  if (task.opportunity.pace !== 'maximum') throw Error('Parallel agents require Maximum pace.')
  return paths.slice(0, n)
}

// A checkpoint is one closed assignment. The project retains the evidence.
// Never serialize the grant, private notes or raw CLI events to the local disk.
export async function runExpedition({
  post,
  protocol,
  cwd,
  signal,
  agents = 1,
  model,
  until = Infinity,
  turns = Infinity,
  tokens = Infinity,
  log = console.log,
  work = research,
  checkpoint = () => {},
  progress = {},
  pulseMs = 30000,
}) {
  // Keep server admission checks and retries inside the original local window.
  const within = (path, body, limit = until) => {
    if (limit <= Date.now()) throw Error('Local deadline reached.')
    return post(
      path,
      body,
      Number.isFinite(limit)
        ? AbortSignal.timeout(Math.max(1, Math.min(2147483647, limit - Date.now())))
        : signal,
    )
  }
  const history = []
  const seen = new Set(progress.seen)
  let used = progress.used || 0,
    completed = progress.completed || 0,
    empty = progress.empty || 0,
    estimate = 60000
  const save = (pending = null) => checkpoint({ used, completed, empty, seen, pending })
  while (Date.now() < until && completed < turns && used < tokens) {
    signal.throwIfAborted()
    if (until - Date.now() < estimate + 15000) return 'Local limit reached.'
    const task = await within('next')
    if (task.done) return 'Project marked the expedition complete.'
    if (task.busy) {
      const wait = Math.max(60, task.retrySeconds || 60) * 1000
      if (Date.now() + wait >= until) return 'Time limit.'
      await sleep(wait, undefined, { signal })
      continue
    }
    if (!task.opportunity || !Number.isSafeInteger(task.deadline)) throw Error('Use a new area prompt.')
    const deadline = Math.min(until, task.deadline)
    if (!task.opportunity.continuous) until = deadline
    if (deadline - Date.now() < Math.min(180000, estimate + 15000))
      return 'Too little time for another search.'
    const start = Date.now()
    const jobs = tracks(task, agents)
    log(
      'Assignment ' +
        task.opportunity.number +
        ' · ' +
        task.opportunity.method +
        ' · ' +
        jobs.length +
        ' agent(s)',
    )
    const archive = await references(task, (path, body) => within(path, body, deadline))
    if (deadline - Date.now() < 20000) return 'Time limit.'
    const { scope, assignment, ...brief } = task
    // The brief is the only place-specific data passed to the model.
    if (task.mode === 'blind') {
      history.length = 0
      seen.clear()
    }
    save(assignment)
    const controller = new AbortController()
    const round = AbortSignal.any([
      signal,
      controller.signal,
      AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    ])
    const send = (path, body) => post(path, body, round)
    const onEvent = ({ usage }) => {
      if (round.aborted) return
      used += (usage?.input_tokens || 0) + (usage?.output_tokens || 0)
      save(assignment)
    }
    // Read-only polls on an open assignment also detect owner revocation.
    const watch = (async () => {
      while (!round.aborted) {
        await sleep(pulseMs, undefined, { signal: round })
        const status = await send('coast/pulse')
        if (status.assignment !== assignment) throw Error('Active assignment changed.')
      }
    })().catch((e) => {
      if (!round.aborted) controller.abort(e)
    })
    const saved = []
    const remember = (r, n) => {
      if (r.rejected) return
      if (n.url) {
        seen.add(fingerprint(n))
        // Once read, another blocked attempt at the same page is redundant.
        // A blocked attempt must never suppress an actual passage.
        if (n.excerpt) seen.add(fingerprint({ url: n.url }))
      }
      while (seen.size > 500) seen.delete(seen.values().next().value)
      history.push({
        question: task.question,
        method: task.method,
        outcome: r.reportBody.outcome,
        gap: n.gap,
        source: n.url ? new URL(n.url).hostname : undefined,
      })
      if (history.length > 24) history.shift()
      save(assignment)
    }
    try {
      // File each reader's evidence immediately. Slow or failed siblings
      // must not hold another reader's work in memory until the deadline.
      const launch = (track) =>
        Promise.resolve()
          .then(() =>
            work({
              task: {
                ...brief,
                archive,
                track,
                opportunity: {
                  ...brief.opportunity,
                  parallelSearches: Math.max(1, Math.floor(brief.opportunity.parallelSearches / jobs.length)),
                },
              },
              protocol,
              history: task.mode === 'blind' ? [] : history,
              deadline: Math.min(deadline - 11000, Date.now() + 180000),
              cwd,
              model,
              signal: round,
              onEvent,
            }),
          )
          .then(
            (notes) => ({ track, notes }),
            () => ({ track, notes: [] }),
          )
      const pending = new Map(jobs.map((track) => [track, launch(track)]))
      let retried = false
      let returned = false,
        duplicate = false,
        covered = false
      while (pending.size) {
        const { track, notes } = await Promise.race(pending.values())
        pending.delete(track)
        round.throwIfAborted()
        if (Date.now() >= deadline) return 'Time limit.'
        if (
          !pending.size &&
          !retried &&
          !returned &&
          !notes.length &&
          used < tokens &&
          deadline - Date.now() > 75000
        ) {
          retried = true
          log('No reader returned a batch. Retrying once on the same assignment.')
          await sleep(2000, undefined, { signal: round })
          pending.set(track, launch(track))
        }
        for (const n of notes) {
          if (!n || !['attempt', 'fact'].includes(n.kind)) continue
          returned = true
          if (n.url && seen.has(fingerprint(n))) {
            duplicate = true
            continue
          }
          if (!n.url && covered) continue
          round.throwIfAborted()
          if (Date.now() >= deadline) return 'Time limit.'
          const receipts = await saveNotes(send, task, [n], remember)
          if (receipts.length && !n.url) covered = true
          saved.push(...receipts)
        }
      }
      if (!returned) throw Error('No research returned. Check your CLI or resume the task.')
      if (!saved.length && duplicate) {
        saved.push(
          ...(await saveNotes(
            send,
            task,
            [
              {
                kind: 'attempt',
                outcome: 'covered',
                gap: 'independent',
                reasoning: 'Only previously recorded passages surfaced. Test a different source series next.',
              },
            ],
            remember,
          )),
        )
      }
      round.throwIfAborted()
      controller.abort()
      await watch
      signal.throwIfAborted()
      if (Date.now() >= deadline) return 'Time limit.'
      await report((path, body) => within(path, body, deadline), saved)
    } finally {
      controller.abort()
      await watch
    }
    completed++
    estimate = Math.min(180000, Math.max(Date.now() - start, Math.round(estimate * 0.8)))
    const useful = saved.some((s) => s.reportBody.outcome === 'found' || s.state === 'private lead')
    empty = useful ? 0 : empty + 1
    save()
    log(
      'Saved ' +
        saved.length +
        ' entries · ' +
        saved.filter((r) => r.posted).length +
        ' public · ' +
        used +
        ' tokens including cached inputs',
    )
    if (empty >= 8 && task.opportunity.range === 'local')
      return 'Eight searches without a new lead. Review the area in My logbook.'
  }
  return 'Local limit reached.'
}
