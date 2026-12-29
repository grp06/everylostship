// Historical account client for the offline legacy-test fixture only.
// Node 22+. Keep the owner key separate from the temporary research session.
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'

const site = 'https://everylostship.com'
const usage = `regions | find "Name or name and year" | leads [--region "North Atlantic"] [--topic date|registry|connection] [--after CURSOR]
start [--minutes 15|30|60|120|480] [--region Ireland | --ship w:ss-justicia-1918] [--share]
next | report [--share] < reading.json | stop | receipts | log
hide RECEIPT | restore RECEIPT | challenge | link GIST_ID`
// Omit private commentary, excerpts, URLs and all authentication fields.
const logFields =
  'id ship verdict state withdrawn points attempted sharedMethod status claim_type claim_value is_main origin milestone'.split(
    ' ',
  )
const id = /^[a-f0-9]{32}$/
const secret = /els_[ap]_[a-f0-9]{32}/i
class Problem extends Error {}
function requireThat(ok, message = usage) {
  if (!ok) throw new Problem(message)
}

async function request(route, key, body) {
  const headers = body ? { 'Content-Type': 'application/json' } : {}
  if (key) headers.authorization = 'Bearer ' + key
  let response, result
  try {
    response = await fetch(site + '/api/' + route, {
      method: body ? 'POST' : 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify(body),
    })
    result = await response.json()
  } catch {
    throw new Problem('Could not confirm delivery. Check log before retrying.')
  }
  requireThat(response.ok, 'HTTP ' + response.status + ' ' + (result?.error || 'Request failed.'))
  return result
}

const post = (route, key, body = {}) => request(route, key, body)

async function choices(route) {
  const page = await request(route)
  return {
    ...page,
    items: page.items.map((item) => ({ ...item, ship: item.caseId || 'w:' + item.slug })),
  }
}

function flags(args, extra) {
  let values
  try {
    values = parseArgs({ args, options: { region: { type: 'string' }, ...extra } }).values
  } catch {
    throw new Problem(usage)
  }
  requireThat(values.region === undefined || /^[\p{L}][\p{L} .’'-]{1,69}$/u.test(values.region))
  return values
}

function settings(args) {
  const values = flags(args, {
    ship: { type: 'string' },
    minutes: { type: 'string' },
    share: { type: 'boolean' },
  })
  const { region: area = '', ship = '', share = false } = values
  const minutes = Number(values.minutes ?? 15)
  requireThat([15, 30, 60, 120, 480].includes(minutes) && !(area && ship))
  requireThat(!ship || /^(?:w:|p:)?[a-z0-9-]{1,180}$/.test(ship))
  requireThat(!secret.test(ship))
  return { minutes, area, ship, share }
}

function reading(input, { assignment, methods }) {
  requireThat(
    input && Buffer.byteLength(input) <= 12000 && !secret.test(input),
    'Check report size and remove credentials.',
  )
  let data
  try {
    data = JSON.parse(input)
  } catch {
    throw new Problem('Expected a report as JSON on stdin.')
  }
  requireThat(
    assignment && data?.assignment === assignment,
    'Use the exact current assignment. Check log or run next.',
  )
  const fields =
    'assignment verdict gap reasoning url page excerpt caveat field value anchor attempted'.split(' ')
  requireThat(
    Object.entries(data).every(([k, v]) =>
      k === 'reproduction'
        ? v === true && data.verdict === 'lead'
        : fields.includes(k) && typeof v === 'string' && !secret.test(v),
    ),
    'Invalid report fields.',
  )
  if (data.attempted !== undefined) {
    requireThat(
      data.verdict === 'inconclusive' && methods?.includes(data.attempted) && data.gap,
      'Use attempted only for an inconclusive report, with a category from methods and a gap.',
    )
  }
  return data
}

// A single atomic file lets a later process resume a run without handling its keys.
// Only IDs and check results go into the offline receipt history.
export async function volunteer(args, input) {
  const [command, arg, ...rest] = args
  if (!command || command === '--help') return usage
  if (command === 'regions' && args.length === 1) return request('regions')
  if (command === 'leads') {
    const params = flags(args.slice(1), { after: { type: 'string' }, topic: { type: 'string' } })
    if (params.topic !== undefined) requireThat(['date', 'registry', 'connection'].includes(params.topic))
    if (params.after !== undefined)
      requireThat(/^\d{1,6}$/.test(params.after) && Number(params.after) % 30 === 0)
    const query = new URLSearchParams(params)
    return choices('leads' + (query.size ? '?' + query : ''))
  }
  if (command === 'find') {
    requireThat(args.length === 2 && /^[\p{L}\d][\p{L}\d .’'&()-]{0,89}$/u.test(arg))
    const name = arg.trim().replace(/\s*\(([12]\d{3})\)$/, ' $1')
    return choices('wrecks?q=' + encodeURIComponent(name))
  }
  const start = command === 'start' ? settings(args.slice(1)) : null
  if (!start) {
    requireThat(!rest.length)
    if (command === 'report') requireThat(arg === undefined || arg === '--share')
    else if (command === 'link') requireThat(/^[a-f0-9]{20,40}$/.test(arg))
    else if (command === 'hide' || command === 'restore') requireThat(id.test(arg))
    else requireThat(['next', 'stop', 'log', 'receipts', 'challenge'].includes(command) && arg === undefined)
  }
  const dir = join(homedir(), '.every-lost-ship')
  const file = join(dir, 'profile.json')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const path of [dir, file]) {
    const s = lstatSync(path, { throwIfNoEntry: false })
    if (!s) continue
    requireThat(
      (path === dir ? s.isDirectory() : s.isFile()) &&
        (!process.getuid || (s.uid === process.getuid() && !(s.mode & 0o077))),
      'Expected a private profile. Check ownership and permissions.',
    )
  }
  let state
  try {
    state = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Problem('Cannot read profile. Keep the original for recovery.')
  }
  function save(initial = false) {
    const tmp = initial ? file : file + '.' + crypto.randomUUID()
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: 'wx' })
    if (!initial) renameSync(tmp, file)
  }
  if (command === 'receipts') return state?.receipts || []
  if (!state) {
    requireThat(
      start || command === 'challenge',
      'No local profile yet. Start a search or link a profile first.',
    )
    const { key } = await post('join')
    requireThat(/^els_p_[a-f0-9]{32}$/.test(key), 'Missing contributor key.')
    state = { owner: key, receipts: [] }
    save(true)
  }
  const { owner } = state
  if (command === 'challenge' || command === 'log') {
    const { alias, github, challenge, runs, work } = await post('me', owner)
    if (command === 'challenge') return { challenge, github }
    return {
      alias,
      github,
      runs,
      work: work.map((row) => Object.fromEntries(logFields.map((key) => [key, row[key]]))),
    }
  }
  if (command === 'link') return post('github', owner, { gist: arg })
  if (command === 'hide' || command === 'restore')
    return post('share', owner, { id: arg, share: command === 'restore' })
  if (command === 'stop') {
    requireThat(state.run, 'No active session.')
    const result = await post('stop', owner, { id: state.run.id })
    delete state.run
    save()
    return result
  }
  if (start) {
    requireThat(
      !state.run || state.run.expires <= Date.now(),
      'A session is active. Use next to resume it or stop to end it.',
    )
    const run = await post('start', owner, start)
    requireThat(
      id.test(run.id) && /^els_a_[a-f0-9]{32}$/.test(run.key) && Number.isSafeInteger(run.expires),
      'Could not confirm session. Check log.',
    )
    state.run = { id: run.id, key: run.key, expires: run.expires, share: start.share }
    save()
  }
  const { run } = state
  requireThat(run?.expires > Date.now(), 'No active session. Stop research.')
  if (command === 'report') {
    requireThat(
      run.share === (arg === '--share'),
      'Sharing must agree with the session. Stop if the user did not opt in.',
    )
    const body = reading(input, run)
    const result = await post('report', run.key, body)
    requireThat(result.recorded && result.receipt === run.assignment, 'Check log for delivery.')
    if (!state.receipts.some((r) => r.receipt === result.receipt)) {
      state.receipts.push({ receipt: result.receipt, check: result.check, postedAtSubmission: result.posted })
      save()
    }
    return { ...result, ...(result.posted ? { url: site + '/finding/' + result.receipt } : {}) }
  }
  const task = await post('next', run.key)
  if (task.done) {
    await post('stop', owner, { id: run.id })
    delete state.run
  } else {
    requireThat(
      id.test(task.assignment) && task.share === run.share,
      'Assignment or sharing mismatch. Stop research.',
    )
    run.assignment = task.assignment
    run.methods = Object.keys(task.methods || {})
  }
  save()
  return task
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2)
    const output = await volunteer(args, args[0] === 'report' ? readFileSync(0, 'utf8') : null)
    const text = typeof output === 'string' ? output : JSON.stringify(output, null, 2)
    requireThat(!secret.test(text), 'Private credentials were withheld.')
    console.log(text)
  } catch (e) {
    console.error(
      e instanceof Problem && !secret.test(e.message)
        ? e.message
        : 'Could not complete the operation. Check your private profile.',
    )
    process.exitCode = 1
  }
}
