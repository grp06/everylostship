import { supervise } from './checkpoint.mjs'
import { parseArgs } from 'node:util'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connection } from './runner.mjs'

async function hiddenKey() {
  if (!process.stdin.isTTY) throw Error('Enter the temporary key at an interactive terminal.')
  process.stdin.setRawMode(true)
  process.stdin.setEncoding('utf8')
  let key = ''
  try {
    process.stdout.write('Temporary area key (hidden) › ')
    for await (const chunk of process.stdin.iterator({ destroyOnReturn: false })) {
      for (const ch of chunk) {
        if (ch === '\u0003' || ch === '\u0004') throw Error('Cancelled.')
        if (ch === '\n' || ch === '\r') return key.trim()
        if (ch === '\u007f') key = key.slice(0, -1)
        else key += ch
        if (key.length > 80) throw Error('Paste only the key.')
      }
    }
    throw Error('Missing key.')
  } finally {
    process.stdin.setRawMode(false)
    process.stdin.pause()
    process.stdout.write('\n')
  }
}

async function main() {
  const { values: v } = parseArgs({
    options: {
      www: { type: 'boolean' },
      model: { type: 'string' },
      agents: { type: 'string' },
      minutes: { type: 'string' },
      turns: { type: 'string' },
      tokens: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (v.help) {
    console.log(
      'node research/expeditions/run.mjs [--www] [--minutes N] [--turns N] [--tokens N] [--agents 1..3] [--model NAME]',
    )
    return
  }
  for (const k of ['minutes', 'turns', 'tokens', 'agents']) {
    if (v[k] !== undefined && (!Number.isSafeInteger(+v[k]) || +v[k] < 1))
      throw Error('Expected a positive integer.')
  }
  if (+v.agents > 3) throw Error('At most three local workers.')
  const origin = v.www ? 'https://www.everylostship.com' : 'https://everylostship.com'
  const signal = new AbortController()
  const cancel = () => signal.abort()
  process.once('SIGINT', cancel)
  process.once('SIGTERM', cancel)
  const res = await fetch(origin + '/coast.txt', {
    redirect: 'error',
    signal: AbortSignal.any([signal.signal, AbortSignal.timeout(15000)]),
  })
  if (!res.ok) throw Error('Protocol unavailable.')
  const protocol = await res.text()
  if (!protocol.startsWith('Every Lost Ship | Area research protocol'))
    throw Error('Unexpected research protocol.')
  console.log(origin + ' · Uses your signed-in Codex CLI. The sharing settings of the supplied grant apply.')
  console.log(
    'Recovery counters and duplicate hashes are saved under ~/.everylostship/. Keep one runner per expedition.',
  )
  console.log('Ctrl+C ends local work. Revoke access separately in My logbook.')
  const post = connection(await hiddenKey(), origin, signal.signal)
  const cwd = await mkdtemp(join(tmpdir(), 'ship-research-'))
  try {
    const summary = await supervise({
      until: v.minutes ? Date.now() + Number(v.minutes) * 60000 : Infinity,
      turns: Number(v.turns || Infinity),
      tokens: Number(v.tokens || Infinity),
      post,
      protocol,
      cwd,
      signal: signal.signal,
      model: v.model,
      agents: Number(v.agents || 1),
    })
    console.log(summary)
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
main().catch((e) => {
  console.error(
    e.status
      ? 'Stopped on project HTTP ' + e.status
      : 'Stopped. Check CLI sign-in, options (--help) and your logbook.',
  )
  console.error(
    'To resume a live expedition, rerun the command with the original key or use Reconnect runner in My logbook.',
  )
  process.exitCode = 1
})
