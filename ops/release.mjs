import { prepareCharts } from './charts.mjs'
import { prepareGuide } from './guide.mjs'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { guard, configure, config, target } from './target.mjs'
import { cloud, workerName, dir, wrangler } from './cloud.mjs'
import { migrate } from './migrate.mjs'
import { smoke } from './smoke.mjs'
import { libraryCheck } from './library.mjs'
import assert from 'node:assert/strict'
const mode = process.argv[2]
assert(['dry', 'deploy', 'rollback', 'verify'].includes(mode))
const dest = dir + 'assets/'
const host = 'everylostship-staging.gpickett00.workers.dev'
assert.equal(target.host, host)
function build() {
  const hash = createHash('sha256')
  const used = new Set()
  for (const root of ['public/', 'ops/assets/', 'worker/', 'catalog/', 'research/', 'ops/']) {
    for (const file of fs.readdirSync(root, { recursive: true }).sort()) {
      const name = root + file
      const st = fs.lstatSync(name)
      assert(!st.isSymbolicLink(), 'No symlinks in release')
      if (!st.isFile()) continue
      const asset = root === 'public/' || root === 'ops/assets/'
      if (!asset && !/\.(js|json|mjs|sql)$/.test(file)) continue
      if (file.split('/').some((p) => p.startsWith('.'))) throw Error('Unexpected dotfile ' + file)
      let bytes = fs.readFileSync(name)
      if (asset) {
        assert(
          !used.has(file) && !/(^_|env|secret|credential|sqlite|\.pem$)/i.test(file),
          'Unexpected asset ' + file,
        )
        used.add(file)
        if (/\.(html|txt|js|xml)$/.test(file)) {
          let text = bytes.toString().replaceAll(/https:\/\/(?:www\.)?everylostship\.com/g, 'https://' + host)
          if (file.startsWith('welcome/') || file === 'community/adapter.js')
            text = text.replace(
              /(credentials:\s*(?:owner\s*\?\s*'same-origin'\s*:\s*)?)'omit'/g,
              "$1'same-origin'",
            )
          bytes = Buffer.from(text)
        }
        fs.mkdirSync(dest + file.split('/').slice(0, -1).join('/'), { recursive: true })
        fs.writeFileSync(dest + file, bytes)
      }
      hash.update(name).update(bytes)
    }
  }
  prepareCharts(dest, used, hash)
  prepareGuide(dir, dest, used, hash)
  for (const file of fs.readdirSync(dest, { recursive: true }))
    if (!fs.statSync(dest + file).isDirectory())
      assert(used.has(file), 'Remove obsolete staging asset ' + file)
  const release = hash.digest('hex').slice(0, 12)
  configure(release)
  return release
}
const historyPath = dir + 'versions.json'
const history = fs.existsSync(historyPath) ? JSON.parse(fs.readFileSync(historyPath)) : []
async function version() {
  const data = await cloud('/workers/scripts/' + workerName + '/deployments')
  const latest = data.deployments[0]
  assert.equal(latest.versions.length, 1)
  const id = latest.versions[0].version_id
  assert(/^[0-9a-f-]{36}$/.test(id))
  return id
}
async function rollback(prior) {
  await guard()
  assert(prior?.verified && history.some((v) => v.id === prior.id && v.verified), 'No verified version')
  configure()
  wrangler(['rollback', prior.id, '--config', config, '--yes', '--message', 'Revert private staging release'])
  assert.equal(await version(), prior.id)
  await smoke(prior.release, prior.library)
}
if (mode === 'dry') {
  console.log('Building', build())
  wrangler(['deploy', '--dry-run', '--config', config])
} else {
  const state = await guard()
  const current = state.exists ? await version() : null
  const previous = history.find((v) => v.id === current)
  assert(
    !state.exists || previous || target.deployed === current,
    'Unknown deployment, refusing to overwrite',
  )
  if (mode === 'verify') {
    assert(previous)
    await smoke(previous.release, previous.library)
    previous.verified = true
    fs.writeFileSync(historyPath, JSON.stringify(history, null, 2))
  } else if (mode === 'rollback') await rollback(history.findLast((v) => v.verified && v.id !== current))
  else {
    assert(
      !state.exists || previous?.verified,
      'Verify the current version or finish recovery before deploying',
    )
    const keys = JSON.parse(fs.readFileSync(dir + 'secrets.json'))
    assert(
      /^[0-9a-f]{64}$/.test(keys.STAGE_KEY) &&
        /^[0-9a-f]{64}$/.test(keys.OPS_KEY) &&
        keys.ADMIN_EMAIL.includes('@') &&
        keys.OPS_KEY !== keys.STAGE_KEY,
    )
    assert(
      Object.keys(keys).every((k) =>
        ['STAGE_KEY', 'OPS_KEY', 'ADMIN_EMAIL', 'ACCESS_EMAILS', 'ARCHIVE_KEY'].includes(k),
      ),
    )
    execFileSync('npm', ['test'], { stdio: 'inherit' })
    for (const name of ['test:atlas', 'test:world']) execFileSync('npm', ['run', name], { stdio: 'inherit' })
    if (process.env.FULL_CHECKS === '1') {
      execFileSync(
        process.execPath,
        [
          '--no-warnings',
          'research/documents/test-d1.mjs',
          process.env.DOCUMENT_INDEX_FILE || 'index.sqlite',
        ],
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            NODE_PATH: [process.env.ELS_RUNTIME_MODULES, process.env.NODE_PATH].filter(Boolean).join(':'),
          },
        },
      )
      for (const name of ['test:d1', 'test:ui', 'test:logbook', 'test:stories', 'test:welcome'])
        execFileSync('npm', ['run', name], { stdio: 'inherit' })
      execFileSync(process.execPath, ['tests/review-ui.mjs'], { stdio: 'inherit' })
      for (const script of ['tests/campaign-runtime.mjs', 'tests/campaign-ui.cjs'])
        execFileSync(process.execPath, [script], { stdio: 'inherit' })
    }
    build()
    wrangler(['deploy', '--config', config, '--dry-run'], true)
    await libraryCheck()
    await migrate()
    const release = build()
    const before = await guard()
    assert.equal(before.exists, state.exists)
    if (before.exists) assert.equal(await version(), current, 'Deployment changed during checks')
    console.log('Releasing private preview', release)
    wrangler([
      'deploy',
      '--config',
      config,
      '--secrets-file',
      dir + 'secrets.json',
      '--message',
      'Staging ' + release,
    ])
    const id = await version()
    assert(id !== current)
    const row = { id, release, library: true, verified: false, at: new Date().toISOString() }
    history.push(row)
    const save = () => fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), { mode: 0o600 })
    save()
    fs.writeFileSync(dir + 'target.json', JSON.stringify({ ...target, deployed: id }, null, 2), {
      mode: 0o600,
    })
    try {
      await smoke(release, true)
      row.verified = true
      save()
    } catch (e) {
      if (previous?.verified) await rollback(previous)
      throw e
    }
  }
}
