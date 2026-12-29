import { runExpedition } from './runner.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

// No grants, passages, URLs, agent messages or raw events. The server resolves
// an uncertain note or report response from the current assignment on restart.
export async function recover(post, limits, dir = join(homedir(), '.everylostship')) {
  const s = await post('coast/pulse', { recovery: true })
  if (!/^[a-f0-9]{64}$/.test(s.expedition)) throw Error('Recovery unavailable.')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, s.expedition + '.json')
  let old = {}
  try {
    old = JSON.parse(readFileSync(file, 'utf8'))
    if (old.version !== 1 || !Array.isArray(old.seen) || !Number.isSafeInteger(old.used))
      throw Error('Invalid checkpoint.')
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  const cap = (k) => Math.min(limits[k] ?? Infinity, old[k] ?? Infinity)
  const until = Math.min(cap('until'), s.continuous ? Infinity : s.deadline)
  const tokens = cap('tokens'),
    turns = cap('turns')
  const completed = Math.max(s.completed, old.completed || 0)
  const checkpoint = ({ used, completed, seen, empty, pending }) => {
    const temp = file + '.' + randomUUID()
    writeFileSync(
      temp,
      JSON.stringify({ version: 1, until, tokens, turns, used, completed, empty, pending, seen: [...seen] }),
      { mode: 0o600, flag: 'wx', flush: true },
    )
    renameSync(temp, file)
  }
  const progress = {
    used: old.used || 0,
    completed,
    empty: old.empty || 0,
    seen: old.seen || [],
    pending: old.pending,
  }
  checkpoint(progress)
  if (
    s.assignment &&
    s.assignment === old.pending &&
    s.reportBody &&
    Date.now() < until &&
    completed < turns
  ) {
    await post(
      'report',
      s.reportBody,
      Number.isFinite(until)
        ? AbortSignal.timeout(Math.max(1, Math.min(2147483647, until - Date.now())))
        : undefined,
    )
    progress.completed++
    progress.pending = null
    checkpoint(progress)
    console.log('Recovered saved evidence and closed the interrupted assignment.')
  }
  return { checkpoint, until, tokens, turns, progress }
}

// A failed batch ends the current reader loop. Only the supervisor can
// restart it, after a successful read-only reconciliation with the project.
export async function supervise(config, dir, pause = sleep) {
  const { post, signal, log = console.log } = config
  let until = config.until ?? Infinity
  for (let outage = 0; ; outage++) {
    signal.throwIfAborted()
    if (Date.now() >= until) return 'Local limit reached.'
    try {
      const state = await recover(post, { ...config, until }, dir)
      until = state.until
      log(
        'Progress · ' +
          state.progress.completed +
          ' reports · ' +
          state.progress.used +
          ' reported tokens' +
          (Number.isFinite(until) ? ' · stop by ' + new Date(until).toISOString() : ''),
      )
      return await runExpedition({ ...config, ...state })
    } catch (error) {
      signal.throwIfAborted()
      if (!error.transient || outage >= 4) throw error
      const delay = Math.max(60000 * 2 ** outage, error.delay || 0)
      if (delay > 900000 || Date.now() + delay >= until) throw error
      log(
        'Project unavailable. Research paused. Checking saved work in ' +
          Math.ceil(delay / 1000) +
          ' seconds.',
      )
      await pause(delay, undefined, { signal })
    }
  }
}
