// Run after admiralty.py. Private input, aggregate output only. These are
// mechanical matching and corruption controls, not independent readings.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { ships } from '../../worker/impact/questions.js'
import { readRegister } from '../../worker/donate/register.js'

const digest = text => createHash('sha256').update(text).digest('hex')
const rows = JSON.parse(readFileSync('.staging/impact/admiralty.json', 'utf8'))
const counts = { edition: 0, disagreement: 0, scuttled: 0, held: 0, eligible: 0, rejectedMutations: 0 }
for (const { slug, date, method, name, tons, url } of rows) {
  const ship = ships.get(slug)
  if (!ship) continue
  counts.edition++
  assert.equal(digest([slug, url, date, method].join('|')).slice(0, 32), ship.sources.list.version)
  const summary = (mass, day, cause) => name + ', ' + mass + ' GRT, was sunk by ' + cause + ' on ' + day + '.'
  const check = (mass = tons, day = date, cause = method, path = url) =>
    readRegister(ship, path, summary(mass, day, cause), digest)
  const observation = await check()
  if (observation) {
    assert.equal(observation.day, date)
    assert.equal(observation.day, ship.day)
    assert.equal(observation.predicate, 'sinking')
    counts.eligible++
  } else if (ship.day !== date) counts.disagreement++
  else if (method === 'scuttled') counts.scuttled++
  else counts.held++
  for (const changed of [
    check(tons + 1), check(tons, date.slice(0, 8) + (date.endsWith('01') ? '02' : '01')),
    check(tons, date, method === 'mine' ? 'bomb' : 'mine'), check(tons, date, method, url + '?copy=1'),
  ]) {
    assert.equal(await changed, undefined, slug)
    counts.rejectedMutations++
  }
}
assert.equal(counts.edition, ships.size)
console.log(counts)
