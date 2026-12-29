import { setTimeout as sleep } from 'node:timers/promises'
import { research } from './cli.mjs'
import { saveNotes, report } from './file.mjs'

export function connection(key, origin, signal, request = fetch) {
  if (
    !/^els_a_[0-9a-f]{32}$/.test(key) ||
    !['https://everylostship.com', 'https://www.everylostship.com'].includes(origin)
  ) {
    throw Error('Check the grant and original atlas hostname.')
  }
  return async (path, data = {}) => {
    if (!['next', 'coast/pulse', 'coast/archive', 'notes', 'report'].includes(path))
      throw Error('Unexpected project path.')
    const body = JSON.stringify(data)
    if (/els_[ap]_/i.test(body)) throw Error('Credential in payload.')
    for (let attempt = 0; attempt < 2; attempt++) {
      signal.throwIfAborted()
      let res
      try {
        res = await request(origin + '/api/' + path, {
          method: 'POST',
          redirect: 'manual',
          body,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        })
        if (res.ok) return await res.json()
      } catch {
        signal.throwIfAborted()
        if (!attempt && ['notes', 'report', 'next'].includes(path)) continue
        throw Error('Project connection interrupted. Check your logbook.')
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
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
  const quote = String(n.excerpt || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  return JSON.stringify([url, quote])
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
}) {
  const history = []
  const seen = new Set()
  let used = 0,
    completed = 0,
    empty = 0,
    estimate = 60000
  while (Date.now() < until && completed < turns && used < tokens) {
    signal.throwIfAborted()
    if (until - Date.now() < estimate + 15000) return 'Local limit reached.'
    const task = await post('next')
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
    const archive = await references(task, post)
    const { scope, assignment, ...brief } = task
    // The brief is the only place-specific data passed to the model.
    if (task.mode === 'blind') {
      history.length = 0
      seen.clear()
    }
    const controller = new AbortController()
    const round = AbortSignal.any([signal, controller.signal])
    const onEvent = ({ usage }) => {
      used += (usage?.input_tokens || 0) + (usage?.output_tokens || 0)
    }
    // Read-only polls on an open assignment also detect owner revocation.
    const watch = (async () => {
      while (!round.aborted) {
        await sleep(30000, undefined, { signal: round })
        const status = await post('coast/pulse')
        if (status.assignment !== assignment) throw Error('Active assignment changed.')
      }
    })().catch((e) => {
      if (!round.aborted) controller.abort(e)
    })
    const saved = []
    const remember = (r, n) => {
      if (r.rejected) return
      if (n.url) seen.add(fingerprint(n))
      if (seen.size > 500) seen.delete(seen.values().next().value)
      history.push({
        question: task.question,
        method: task.method,
        outcome: r.reportBody.outcome,
        gap: n.gap,
        source: n.url ? new URL(n.url).hostname : undefined,
      })
      if (history.length > 24) history.shift()
    }
    try {
      // File each reader's evidence immediately. Slow or failed siblings
      // must not hold another reader's work in memory until the deadline.
      const pending = new Map(
        jobs.map((track) => [
          track,
          Promise.resolve()
            .then(() =>
              work({
                task: {
                  ...brief,
                  archive,
                  track,
                  opportunity: {
                    ...brief.opportunity,
                    parallelSearches: Math.max(
                      1,
                      Math.floor(brief.opportunity.parallelSearches / jobs.length),
                    ),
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
            ),
        ]),
      )
      let returned = false,
        duplicate = false,
        covered = false
      while (pending.size) {
        const { track, notes } = await Promise.race(pending.values())
        pending.delete(track)
        round.throwIfAborted()
        if (Date.now() >= deadline) return 'Time limit.'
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
          const receipts = await saveNotes(post, task, [n], remember)
          if (receipts.length && !n.url) covered = true
          saved.push(...receipts)
        }
      }
      if (!returned) throw Error('No research returned. Check your CLI or resume the task.')
      if (!saved.length && duplicate) {
        saved.push(
          ...(await saveNotes(
            post,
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
      await report(post, saved)
    } finally {
      controller.abort()
      await watch
    }
    completed++
    estimate = Math.min(180000, Math.max(Date.now() - start, Math.round(estimate * 0.8)))
    const useful = saved.some((s) => s.reportBody.outcome === 'found' || s.state === 'private lead')
    empty = useful ? 0 : empty + 1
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
