import fs from 'node:fs'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'

export function prepareGuide(dir, dest, used, hash) {
  const folder = dir + 'guide/'
  const file = dir + 'secrets.json'
  if (!fs.existsSync(folder + 'manifest.json')) {
    assert(!fs.existsSync(file) || !JSON.parse(fs.readFileSync(file)).ARCHIVE_KEY, 'Missing private guide')
    return
  }
  const keys = JSON.parse(fs.readFileSync(file))
  const key = Buffer.from(keys.ARCHIVE_KEY || '', 'base64')
  assert.equal(key.length, 32, 'Generate the private archive key before building')
  const manifest = JSON.parse(fs.readFileSync(folder + 'manifest.json'))
  assert.equal(Object.keys(manifest).length, 257)
  fs.mkdirSync(dest + 'guide', { recursive: true })
  for (const [name, digest] of Object.entries(manifest)) {
    assert(/^(sources|[0-9a-f]{2})$/.test(name))
    const bytes = fs.readFileSync(folder + name)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digest)
    const asset = 'guide/' + name + '.bin'
    assert(!used.has(asset))
    used.add(asset)
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(Buffer.from(name))
    fs.writeFileSync(
      dest + asset,
      Buffer.concat([nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]),
    )
    hash.update(asset).update(digest)
  }
}

if (import.meta.main && process.argv[2] === 'enable') {
  const file = '.staging/secrets.json'
  assert(fs.existsSync('.staging/guide/manifest.json'), 'Build the private guide first')
  const keys = JSON.parse(fs.readFileSync(file))
  assert(keys.OPS_KEY && keys.STAGE_KEY)
  if (!keys.ARCHIVE_KEY) {
    keys.ARCHIVE_KEY = randomBytes(32).toString('base64')
    fs.writeFileSync(file + '.new', JSON.stringify(keys, null, 2), { mode: 0o600, flag: 'wx' })
    fs.renameSync(file + '.new', file)
  }
  console.log('Private archive key ready')
}
