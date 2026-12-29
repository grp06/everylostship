import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { records } from '../worker/discovery/records.js'

const heathfield = records.find((r) => r.slug === 'heathfield-1910-e840d1e83880')

test('the launch ruling preserves the catalog discrepancy and points to the right scans', () => {
  const { slug, name, year, answer, evidence } = heathfield
  const ship = JSON.parse(readFileSync('public/histories/data/' + slug.slice(-2) + '.json'))[slug]
  assert.equal(ship.name, name.toUpperCase())
  assert.equal(Number(ship.date.slice(0, 4)), year)
  assert.equal(ship.facts.built, 1875)
  assert.equal(ship.facts.tonnage, '2140 gross')
  assert.match(answer, /19 September 1887/)
  const [inquiry, notice, list] = evidence
  assert.match(inquiry.url, /plimsoll\.southampton\.gov\.uk\/SOTON_Documents\/Plimsoll\/19915\.pdf/)
  assert.match(inquiry.text, /1875.*94332.*1887/)
  assert.match(notice.url, /marineengineera07unkngoog\/page\/n280\/mode\/1up$/)
  assert.match(notice.locator, /1 October 1887.*251/)
  assert.match(notice.text, /290 feet.*283\.3 feet/)
  assert.match(list.url, /marineengineera07unkngoog\/page\/n367\/mode\/1up$/)
  assert.match(list.locator, /1 January 1888.*338/)
  assert.match(list.text, /same journal.*2,140 gross tons.*190 nominal horsepower/i)
})

test('Thistlemor distinguishes the survivor count from the unexplained UKHO figure', () => {
  const { mission, answer, evidence, followups } = records.find((r) => r.slug === 'thistlemor-1909-9d812442a747')
  assert.equal(mission, 'lead')
  assert.match(answer, /nine.*Thistlemor.*Busher said/i)
  const [court, paper, inquest, entry] = evidence
  assert.match(court.url, /Plimsoll\/19722\.pdf#page=3$/)
  assert.match(court.text, /nine of them alive, and one dead/)
  assert.match(paper.url, /Devon%20Newspapers%201909\.pdf#page=3$/)
  assert.match(inquest.url, /Devon%20Newspapers%201909\.pdf#page=11$/)
  assert.match(entry.text, /eight men recovered by SS Arndale.*no names/i)
  assert.deepEqual(followups.map((f) => f.id), ['log', 'busher', 'minto'])
  assert.match(followups[0].source, /nationalarchives\.gov\.uk\/details\/r\/C1732320$/)
  assert.match(followups[0].method, /118857.*BT 165\/461.*1910/)
})

test('public questions have distinct targets, cited evidence and a usable starting source for every follow-up', () => {
  const targets = new Set()
  for (const { slug, mission, question, evidence, followups } of records) {
    assert(evidence.length)
    for (const { url, locator } of evidence) {
      const source = new URL(url)
      assert.equal(source.protocol, 'https:')
      assert(!source.username && !source.password)
      assert(locator.trim())
    }
    for (const id of [mission, ...followups.map((f) => f.id)]) {
      assert.match(id, /^[a-z0-9-]+$/)
      const key = slug + '/' + id
      assert(!targets.has(key), key)
      targets.add(key)
    }
    for (const followup of followups) {
      assert.notEqual(followup.question, question)
      assert(followup.method.trim())
      assert.equal(new URL(followup.source).protocol, 'https:')
    }
  }
  assert.deepEqual(heathfield.followups.map((f) => f.id).sort(), ['length', 'registry', 'yard'])
})
