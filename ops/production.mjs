import { folioAssets } from './folio-assets.mjs'
// Build only. Publishing requires an explicit Wrangler deployment.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { prepareCharts } from './charts.mjs'
import { prepareGuide } from './guide.mjs'

process.umask(0o077)
const dir = '.production/'
const dest = dir + 'assets/'
const used = new Set()
const hash = createHash('sha256')
const keys = JSON.parse(fs.readFileSync(dir + 'secrets.json'))
assert.deepEqual(Object.keys(keys).sort(), ['ADMIN_EMAIL', 'ARCHIVE_KEY'])
assert(keys.ADMIN_EMAIL?.includes('@') && keys.ARCHIVE_KEY)
assert(fs.existsSync(dir + 'guide/manifest.json'))
assert(!fs.existsSync(dest), 'Move the previous production assets aside before rebuilding')
const paths = execFileSync('git', ['ls-files', '-z', 'public/'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
for (const path of [...paths, 'ops/assets/ops.html', 'ops/assets/ops.js', 'ops/assets/ops.css']) {
  const name = path.replace(/^(public|ops\/assets)\//, '')
  assert(fs.lstatSync(path).isFile() && !used.has(name))
  assert(/^[a-z0-9][a-z0-9_.\/-]*$/i.test(name) && !/(^|\/)\.|^guide\//i.test(name))
  used.add(name)
  let bytes = fs.readFileSync(path)
  if (path.startsWith('ops/'))
    bytes = Buffer.from(
      bytes.toString().replace('Private staging', 'Production').replace('Off for staging.', 'Off.'),
    )
  fs.mkdirSync(dest + name.split('/').slice(0, -1).join('/'), { recursive: true })
  fs.writeFileSync(dest + name, bytes)
  hash.update(name).update(bytes)
}
for (const [file, source] of Object.entries(folioAssets)) {
  const name = 'folio/tools/' + file
  assert(!used.has(name))
  used.add(name)
  const bytes = fs.readFileSync('node_modules/' + source)
  fs.mkdirSync(dest + 'folio/tools', { recursive: true })
  fs.writeFileSync(dest + name, bytes)
  hash.update(name).update(bytes)
}
prepareCharts(dest, used, hash)
prepareGuide(dir, dest, used, hash)
console.log('Production assets checked', used.size, hash.digest('hex'))
