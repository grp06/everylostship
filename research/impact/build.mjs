// The worker needs a check against the pinned edition, not the full text.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { normalize } from '../../worker/evidence.js'
import { methods } from '../../worker/impact/methods.js'

const read = (file) => JSON.parse(readFileSync(file))
const rows = read('.staging/impact/admiralty.json')
const edition = {}
const events = {
  'was torpedoed': 'torpedo',
  'was mined': 'mine',
  'struck a mine': 'mine',
  'was bombed': 'bomb',
  'was scuttled': 'scuttled',
}
for (const { slug, name, year, tons, date, method, url } of rows) {
  if (!method) continue
  const h = read('public/histories/data/' + slug.slice(-2) + '.json')[slug]
  assert(h.name === name && h.facts.tonnage === tons + ' gross' && Number(h.date.slice(0, 4)) === year)
  assert(!edition[slug])
  const known = [...new Set((h.facts.events || []).map((e) => events[e]).filter(Boolean))]
  assert(known.length <= 1)
  const part = url.match(/LossesBrMS(1914-16|1917|1918)\.htm$/)[1]
  // A fingerprint catches changes to the reading. It is not a secret.
  const fingerprint = createHash('sha256')
    .update([slug, url, date, method].join('|'))
    .digest('hex')
    .slice(0, 32)
  edition[slug] = [name, tons, h.date, known[0] || null, part, fingerprint]
}
// A registered account is a curated public citation. Never use a private
// report, archive mirror or a second transcription in place of an account.
const seen = new Set()
for (const file of ['diaries', 'accounts']) {
  for (const r of read('research/impact/' + file + '.json')) {
    assert(edition[r.slug] && !seen.has(r.slug), r.slug)
    seen.add(r.slug)
    const url = new URL(r.url)
    assert.equal(url.protocol, 'https:')
    assert(!url.username && !url.password && !url.search && !url.hash)
    assert(!/(^|[.])(naval-history[.]net|histomar[.]net)$/.test(url.hostname))
    assert(file === 'diaries' || (r.lineage && r.lineage !== 'hmso'))
    assert(Object.hasOwn(methods, r.method) && r.ask && r.note && r.locator && r.anchor)
    assert.equal(normalize(r.anchor), r.anchor)
    assert(!normalize(r.ask + ' ' + r.locator).includes(r.anchor))
  }
}
const content = JSON.stringify(edition) + '\n'
const file = 'worker/impact/edition.json'
if (process.argv.includes('--write')) writeFileSync(file, content)
else assert.equal(content, readFileSync(file, 'utf8'))
console.log(Object.keys(edition).length, 'unique loss questions')
