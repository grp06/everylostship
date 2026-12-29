// Node 22+. Only this process handles the temporary bearer and withdrawal codes.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { browse, choose, ChoiceError } from './choose.mjs'

const site = 'https://everylostship.com'
const help = `find NAME | place TOWN | regions | leads [--region REGION]
start [--ship SLUG | --region REGION | --place TOWN | --target ID]
start --share [--ship SLUG] [--check]
status | file [--share] < report.json | stop
history [--refresh] [--since YYYY-MM-DD] [--limit N] [--offset N] | withdraw RECEIPT_ID`
const id = /^[0-9a-f]{32}$/
const secret = /els_[dap]_|[a-f0-9]{64}/i
const digest = (text) => createHash('sha256').update(text).digest('hex')
class Problem extends Error {}
function ensure(ok, message = help) {
  if (!ok) throw new Problem(message)
}

async function request(path, body, key) {
  ensure(/^\/api\//.test(path))
  const headers = body ? { 'Content-Type': 'application/json' } : {}
  if (path === '/api/donate/result') headers.origin = site
  if (key) headers.authorization = 'Bearer ' + key
  let res, data
  try {
    res = await fetch(site + path, {
      method: body ? 'POST' : 'GET',
      headers,
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(body),
    })
    data = await res.json()
  } catch {
    throw new Problem(
      'No confirmation. Check status. Never repeat a start. Retry a filing only with identical input.',
    )
  }
  if (!res.ok) {
    const message =
      res.status === 429
        ? 'Rate limit or no eligible assignment. Stop here.'
        : res.status === 410
          ? 'Expired or already resolved. Stop here.'
          : res.status === 404
            ? 'No matching research question. Check the selected target.'
            : res.status === 400
              ? data?.error || 'Invalid report or question.'
              : 'Request failed. Check status before continuing.'
    throw Object.assign(new Problem('HTTP ' + res.status + ' ' + message), { status: res.status })
  }
  return data
}

// Keep guest receipts separate from older account profiles. An atomic rename
// commits each update. A second process must not spend the same allowance.
function privatePath(path, directory = false) {
  const st = lstatSync(path, { throwIfNoEntry: false })
  if (!st) return false
  ensure(
    (directory ? st.isDirectory() : st.isFile() && st.nlink === 1) &&
      (!process.getuid || (st.uid === process.getuid() && !(st.mode & 0o077))),
    'Check ownership and permissions of the private guest history.',
  )
  return true
}
// Each lock contains one PID. Only reclaim a dead process's own entry.
// An active owner or competing cleanup always wins over a second start.
function acquire(lock) {
  const busy = 'Guest history is busy. Wait for the other command to finish.'
  try {
    mkdirSync(lock, { mode: 0o700 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    ensure(privatePath(lock, true), busy)
    const [owner] = readdirSync(lock)
    ensure(/^[1-9]\d{0,9}$/.test(owner), busy)
    try {
      process.kill(Number(owner), 0)
      throw new Problem(busy)
    } catch (err) {
      if (err.code !== 'ESRCH') throw new Problem(busy)
    }
    unlinkSync(join(lock, owner))
    rmdirSync(lock)
    mkdirSync(lock, { mode: 0o700 })
  }
  const mine = join(lock, String(process.pid))
  writeFileSync(mine, '', { mode: 0o600, flag: 'wx' })
  return () => {
    unlinkSync(mine)
    rmdirSync(lock)
  }
}
async function withState(fn) {
  const dir = join(homedir(), '.every-lost-ship')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  privatePath(dir, true)
  const file = join(dir, 'guest.json')
  const release = acquire(file + '.lock')
  try {
    const state = privatePath(file) ? JSON.parse(readFileSync(file, 'utf8')) : { receipts: [] }
    ensure(Array.isArray(state.receipts), 'Unreadable guest history. Keep the original for recovery.')
    function save() {
      const tmp = file + '.' + randomUUID()
      writeFileSync(tmp, JSON.stringify(state), { flag: 'wx', mode: 0o600 })
      renameSync(tmp, file)
    }
    // A private review can be checked for seven days. Discard expired
    // access on the next use. Withdrawal authority has no such deadline.
    let changed = false
    for (const row of state.receipts) {
      if (row.access && row.access.until <= Date.now()) {
        delete row.access
        changed = true
      }
    }
    if (state.run?.expires <= Date.now() && state.run.key) {
      state.run = { expires: state.run.expires }
      changed = true
    }
    if (changed) save()
    return await fn(state, save)
  } finally {
    release()
  }
}

function checkGrant(task, body, second) {
  const target = body.target
  ensure(task && typeof task.id === 'string' && !secret.test(JSON.stringify(task)), 'Invalid assignment.')
  const match = body.share
    ? /^impact\/[a-z0-9-]+(?:\/(check|search))?$/.test(task.id) &&
      (target === 'impact' || target === 'impact/' + task.slug) &&
      task.id.split('/')[1] === task.slug &&
      (!second || task.id === target + '/check')
    : !task.id.startsWith('impact/') && !task.reading?.canShare && (!target || target === task.id)
  ensure(match, 'Assignment changed or did not match the request. Stop without filing.')
}

function report(input, run, share) {
  ensure(typeof input === 'string' && Buffer.byteLength(input) <= 8000, 'Send one JSON report on stdin.')
  let b
  try {
    b = JSON.parse(input)
  } catch {
    throw new Problem('Send one JSON report on stdin.')
  }
  ensure(
    b && ['lead', 'unresolved'].includes(b.outcome) && typeof b.summary === 'string',
    'Check the outcome and summary.',
  )
  ensure(
    !secret.test(JSON.stringify(b)) && ![b.summary, b.locator].some((s) => /[a-f0-9]{32}/i.test(s)),
    'Remove credentials from the report.',
  )
  const lead = b.outcome === 'lead'
  const { task } = run
  const allowed = ['outcome', 'summary']
  if (lead) allowed.push('locator', 'url')
  if (lead && task.reading) allowed.push('reading', 'share')
  ensure(
    Object.keys(b).every((k) => allowed.includes(k)),
    'Unexpected report fields.',
  )
  ensure(b.share === undefined || b.share === share, 'Sharing requires matching permission at filing.')
  if (run.share && lead && task.reading?.canShare)
    ensure(share, 'Confirm sharing with --share when filing this reading. Stop if permission changed.')
  if (share) {
    ensure(
      run.share && task.reading?.canShare && b.reading && lead,
      'Sharing requires an eligible reading and explicit permission at both steps.',
    )
    b.share = true
  }
  if (lead && (run.share || b.reading)) {
    ensure(
      b.reading && (task.search || b.url === task.source),
      'Use the assigned source and reading fields, or file unresolved.',
    )
  }
  if (b.reading) {
    ensure(
      task.reading &&
        Object.keys(b.reading).sort().join() === [...task.reading.fields].sort().join() &&
        task.reading.methods.includes(b.reading.method),
      'Check the requested reading fields.',
    )
  }
  return b
}

const visible = ({ claimCode, access, ...item }) => item

async function history(args, state) {
  let opts
  try {
    opts = parseArgs({
      args,
      options: {
        refresh: { type: 'boolean' },
        since: { type: 'string' },
        limit: { type: 'string' },
        offset: { type: 'string' },
      },
    }).values
  } catch {
    throw new Problem(help)
  }
  const limit = Number(opts.limit ?? 10),
    offset = Number(opts.offset ?? 0)
  ensure(
    Number.isSafeInteger(offset) &&
      offset >= 0 &&
      Number.isInteger(limit) &&
      limit > 0 &&
      limit <= (opts.refresh ? 20 : 1000),
    'Choose a positive limit up to 1000 offline or 20 with --refresh, and a nonnegative offset.',
  )
  if (opts.since !== undefined) {
    ensure(
      /^\d{4}-\d{2}-\d{2}$/.test(opts.since) &&
        Number.isFinite(Date.parse(opts.since)) &&
        new Date(opts.since).toISOString().startsWith(opts.since),
      'Choose a real UTC date as YYYY-MM-DD.',
    )
  }
  const receipts = opts.since ? state.receipts.filter((r) => r.filed >= opts.since) : state.receipts
  const items = receipts.slice(offset, offset + limit).map(visible)
  if (opts.refresh) {
    const current = new Map()
    for (const [i, item] of items.entries()) {
      const { access } = receipts[offset + i]
      if (access) {
        // Use the same short-lived proof as the receipt tab. A private
        // summary is never cached or included in the history output.
        try {
          const { update } = await request('/api/donate/result', { id: item.id, secret: access.secret })
          if (update) item.review = update
        } catch (e) {
          if (e.status !== 403) throw e
          item.review = 'Private review unavailable'
        }
      }
      if (!item.shared || item.withdrawn) continue
      const { slug } = item
      ensure(/^[a-z0-9-]+$/.test(slug))
      if (!current.has(slug)) {
        const { ships } = await request('/api/impact?ship=' + slug)
        const s = ships[0]
        ensure(s?.slug === slug, 'No matching ship record.')
        current.set(slug, {
          status: s.status,
          added: s.added,
          changes: s.history,
          url: site + '/impact?ship=' + slug,
        })
      }
      item.impact = current.get(slug)
    }
  }
  return { total: receipts.length, items }
}

export async function donate(args, input) {
  const [action, ...rest] = args
  if (!action || action === '--help') return help
  if (['regions', 'leads', 'find', 'place'].includes(action)) return browse(args, request)
  return withState(async (state, save) => {
    const run = state.run
    const active = run?.expires > Date.now()
    if (action === 'history') return history(rest, state)
    if (action === 'withdraw') {
      ensure(rest.length === 1 && id.test(rest[0]))
      const row = state.receipts.find((r) => r.id === rest[0])
      ensure(row?.shared, 'No matching shared reading on this device.')
      if (!row.withdrawn) {
        const response = await request('/api/impact/withdraw', { id: row.id, claimCode: row.claimCode })
        ensure(response?.withdrawn === true, 'Could not confirm withdrawal.')
        row.withdrawn = true
        delete row.claimCode
        save()
      }
      return visible(row)
    }
    if (action === 'start') {
      ensure(!active, 'An assignment is active. Use status to resume it.')
      const body = await choose(rest, request, state.receipts)
      const proof = randomBytes(32).toString('hex')
      body.ticket = digest(proof).slice(0, 32)
      // Record a pending start before the request. Never replace an uncertain
      // grant with a second assignment if the first response was lost.
      state.run = { expires: Date.now() + 15 * 60000 }
      save()
      let grant
      try {
        grant = await request('/api/donate/start', body)
      } catch (error) {
        if (error.status >= 400 && error.status < 500) {
          delete state.run
          save()
        }
        throw error
      }
      const { task, key, expires } = grant
      checkGrant(task, body, rest.includes('--check'))
      ensure(
        /^els_d_[a-f0-9]{64}$/.test(key) && Number.isSafeInteger(expires) && expires > Date.now(),
        'No valid grant. Stop here.',
      )
      state.run = { task, expires, key, proof, share: !!body.share }
      save()
      return { task, expires, share: state.run.share }
    }
    if (action === 'stop' && !rest.length) {
      delete state.run
      save()
      return { stopped: true, expires: run?.expires }
    }
    if (action === 'status' && !rest.length) {
      if (!active) return { active: false, expired: !!run }
      if (!run.task) return { active: false, uncertain: true, expires: run.expires }
      return { active: true, task: run.task, expires: run.expires, share: run.share, pending: !!run.pending }
    }
    ensure(action === 'file' && (!rest.length || (rest.length === 1 && rest[0] === '--share')))
    ensure(active && run.key, 'No active assignment. Check history and stop.')
    const b = report(input, run, rest[0] === '--share')
    const hash = digest(JSON.stringify(b))
    ensure(!run.pending || run.pending === hash, 'Delivery uncertain. Retry only the identical report.')
    const pending = !!run.pending
    run.pending = hash
    save()
    let res
    try {
      res = await request('/api/donate/file', b, run.key)
    } catch (error) {
      if (!pending && error.status === 400) {
        delete run.pending
        save()
      }
      throw error
    }
    const receiptId = res.receipt?.split('/').at(-1)
    ensure(
      id.test(receiptId) &&
        res.receipt === site + '/donate/receipt/' + receiptId &&
        res.outcome === b.outcome &&
        id.test(res.claimCode),
      'Could not verify the receipt. Check status.',
    )
    if (run.proof)
      ensure(
        receiptId === digest('guest-receipt:' + digest(run.proof).slice(0, 32)).slice(0, 32),
        'Receipt did not match this assignment. Check status.',
      )
    const { task } = run
    const shared = res.reading?.sharedAtFiling === true
    const item = {
      id: receiptId,
      receipt: res.receipt,
      task: task.id,
      slug: task.slug,
      name: task.name,
      question: task.question,
      filed: new Date(Date.now()).toISOString(),
      outcome: b.outcome,
      shared,
      ...(res.reading && { reading: { matched: !!res.reading.matched, sharedAtFiling: shared } }),
      ...(shared && { claimCode: res.claimCode }),
      ...(run.proof &&
        !task.reading &&
        res.claimUntil > Date.now() && {
          access: { secret: run.proof, until: res.claimUntil },
        }),
    }
    state.receipts.unshift(item)
    delete state.run
    save()
    return visible(item)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2)
    const output = await donate(args, args[0] === 'file' ? readFileSync(0, 'utf8') : undefined)
    const text = typeof output === 'string' ? output : JSON.stringify(output, null, 2)
    ensure(!secret.test(text), 'Private credentials withheld.')
    console.log(text)
  } catch (error) {
    console.error(
      (error instanceof Problem || error instanceof ChoiceError) && !secret.test(error.message)
        ? error.message
        : 'Could not complete the request. Check status and history.',
    )
    process.exitCode = 1
  }
}
