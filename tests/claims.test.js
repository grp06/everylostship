import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { database } from './local.js'
import { classify, claimStatement, sourceOrigin } from '../worker/claims.js'
import { normalize } from '../worker/evidence.js'
import { cases } from '../public/cases.js'

const gazette = 'https://www.thegazette.co.uk/notice/11'
const court = 'https://www.courtlistener.com/opinion/3928/clearwater/'
const parliament = 'https://api.parliament.uk/historic-hansard/commons/1912/mar/12/clearwater'
const ship = 'w:clearwater-1912'
const task = { ship, topic: 'refloat' }
const first = {
  excerpt: 'Clearwater was refloated the next morning by a tug in 1912.',
  value: 'was refloated the next morning',
  field: 'answer',
  url: gazette,
}
const second = {
  excerpt: 'At dawn Clearwater was refloated the following morning with help from the crew.',
  value: 'was refloated the following morning',
  field: 'answer',
  url: court,
}
const typed = (topic, field, value, excerpt = value) => classify({ field, value, excerpt }, { topic, ship })
test('compare event dates, names and flags without assuming that the first incident was the final loss', () => {
  const sinking = typed('date', 'answer', 'sank on 20th July 1918')
  assert.deepEqual(sinking, { claim_type: 'sinking', claim_value: '1918-07-20', is_main: 1 })
  assert.deepEqual(typed('date', 'sinking', 'July 20, 1918', 'Clearwater went down July 20, 1918.'), sinking)
  assert.deepEqual(typed('date', 'answer', '20 Jul. 1918', 'Clearwater sank on 20 Jul. 1918.'), sinking)
  assert.equal(typed('date', 'answer', 'torpedoed on 20 July 1918').claim_type, 'attack')
  assert.equal(typed('date', 'answer', 'Clearwater grounded on March 14, 1912').claim_type, 'grounding')
  assert.equal(typed('date', 'sinking', '20 July 1918', 'Clearwater attacked 20 July 1918').is_main, 0)
  for (const v of [
    'sank on 31 February 1980',
    'sank on April 6',
    'probably sunk on 8 May 1982',
    'sank in May 1982',
    'attacked and sank on 9 June 1916',
  ])
    assert.equal(typed('date', 'answer', v).claim_type, 'unclassified')
  assert.deepEqual(typed('identity', 'vessel', 'S.S. Hébé'), typed('identity', 'vessel', 'Hebe'))
  assert.equal(typed('identity', 'vessel', 'Thetis', 'The vessel was probably Thetis').is_main, 0)
  assert.equal(typed('registry', 'answer', 'flying the British flag').claim_value, 'GB')
  assert.equal(typed('registry', 'answer', 'a British owner with a Panamanian flag').is_main, 0)
  assert.equal(typed('registry', 'answer', 'Panamanian flag').claim_value, 'PA')
  assert.equal(typed('ss-justicia-1918', 'answer', 'taken in tow by Sonia at 2:30 pm').claim_value, '14:30')
  assert.equal(
    typed('ss-justicia-1918', 'answer', 'Sonia took her in tow at 6.30 that evening').claim_value,
    '18:30',
  )
  assert.equal(typed('ss-justicia-1918', 'answer', 'Sonia took her in tow at 6.30').is_main, 0)
  assert.equal(
    typed('ss-justicia-1918', 'answer', 'at 2:30 pm', 'Justicia was attacked at 2:30 pm.').is_main,
    0,
  )
  assert.equal(
    typed('collision', 'answer', 'USS Angel', 'Clearwater collided with USS Angel').claim_value,
    'angel',
  )
  assert.equal(typed('identity', 'built', '1980').is_main, 0)
  assert.equal(typed('refloat', 'answer', 'was not refloated').claim_value, 'no')
  assert.equal(typed('refloat', 'answer', 'was not refloated until the next day').is_main, 0)
  assert.equal(typed('refloat', 'answer', 'was refloated', 'the stern section was refloated').is_main, 0)
  assert.equal(
    typed('date', 'sinking', 'July 20, 1918', 'The ship sank on July 19, 1918, as recorded on July 20, 1918.')
      .is_main,
    0,
  )
})
test('unknown, copied and secondary sources cannot stand in for a distinct original', () => {
  assert.equal(sourceOrigin(first, { record: gazette, isReprint: true }), null)
  assert.equal(
    sourceOrigin(first, { record: 'https://www.rmg.co.uk/collections/objects/rmgc-object-200' }),
    null,
  )
  assert.equal(
    sourceOrigin(first, { record: 'https://www.thegazette.co.uk/notice/13' }),
    sourceOrigin(first, { record: gazette }),
  )
  assert.equal(
    sourceOrigin(first, { record: 'https://archive.org/download/HECCR1890/1984_djvu.txt' }),
    sourceOrigin(first, { record: 'https://heritage.lrfoundation.org.uk/collections/archive/1234567' }),
  )
  assert.equal(
    sourceOrigin(first, { record: parliament }),
    sourceOrigin(first, { record: 'https://hansard.parliament.uk/Commons/1912-03-12/debates/x' }),
  )
})
function setup() {
  const { db } = database()
  const q = (sql, ...args) => ({ run: () => db.prepare(sql).run(...args) })
  let i = 0
  const add = (
    body,
    {
      person,
      role = 'manual',
      share = 1,
      starter = 0,
      target = null,
      verdict = 'lead',
      subject = task,
      kind = 'agent',
    } = {},
  ) => {
    const at = ++i,
      id = 'report' + at
    person ??= 'person' + at
    db.prepare('INSERT OR IGNORE INTO people VALUES(?,?,?,NULL,NULL,?)').run(
      person,
      'secret' + at,
      person,
      at,
    )
    db.prepare("INSERT INTO runs VALUES(?,?,?,'','',1,1,1,1)").run(id, 'key' + at, person)
    db.prepare("INSERT INTO preferences VALUES(?,?,'discover',?)").run(id, share, target)
    db.prepare(
      'INSERT INTO work(id,run,person,mission,role,assigned,finished,verdict,excerpt) VALUES(?,?,?,?,?,?,?,?,?)',
    ).run(id, id, person, subject.ship + ':' + id, role, at, at, verdict, body.excerpt)
    db.prepare("INSERT INTO submission VALUES(?,?,'Clearwater',1912,'Ireland',NULL,NULL)").run(id, kind)
    const { url, excerpt, value, field } = body
    db.prepare(
      "INSERT INTO evidence(id,ship,field,val,value_key,record,archive,state,fingerprint,predecessor,starter) VALUES(?,?,?,?,?,?,?,'text matched',?,?,?)",
    ).run(
      id,
      subject.ship,
      field,
      value,
      normalize(value),
      url,
      new URL(url).hostname,
      normalize(excerpt),
      target,
      starter,
    )
    claimStatement(q, id, at, body, subject, { record: url }).run()
    if (share)
      db.prepare(
        "UPDATE evidence SET state='duplicate' WHERE id=? AND state='text matched' AND NOT EXISTS(SELECT 1 FROM notebook WHERE id=?)",
      ).run(id, id)
    return id
  }
  const status = (key = ship) => db.prepare('SELECT status FROM progress WHERE ship=?').get(key)?.status
  const get = (id) => db.prepare('SELECT * FROM notebook WHERE id=?').get(id)
  const withdraw = (id, n = 1) => db.prepare('UPDATE evidence SET withdrawn=? WHERE id=?').run(n, id)
  const rows = () => db.prepare('SELECT * FROM claim_progress ORDER BY first_id').all()
  return { add, status, get, withdraw, rows, db }
}

test('a blind paraphrase can support a claim, a fresh objection or withdrawal changes it immediately', () => {
  const { add, status, get, withdraw, rows, db } = setup()
  const a = add(first)
  const b = add(second, { role: 'blind' })
  assert.equal(status(), 'corroborated')
  assert.equal(get(a).points, 2)
  assert.deepEqual(
    { ...rows()[0] },
    {
      ship,
      claim_type: 'refloat',
      claim_value: 'yes',
      readings: 2,
      is_main: 1,
      origins: 2,
      contributors: 2,
      status: 'corroborated',
      first_id: a,
      blind_id: b,
    },
  )
  const partial = add({
    ...second,
    excerpt: 'Clearwater remained aground for a week.',
    value: 'remained aground for a week',
    url: parliament,
  })
  assert.equal(get(partial).points, 1)
  assert.equal(status(), 'corroborated')
  const c = add({
    ...second,
    value: 'was never refloated',
    excerpt: 'The ferry Clearwater was never refloated by the salvors.',
    url: parliament,
  })
  assert.equal(status(), 'disputed')
  assert.equal(get(c).claim_value, 'no')
  withdraw(c)
  assert.equal(status(), 'corroborated')
  const objection = add(
    { ...second, field: 'built', value: '1902', excerpt: 'Clearwater was actually built in 1902.' },
    { verdict: 'challenges', target: a },
  )
  assert.equal(status(), 'disputed')
  withdraw(objection)
  withdraw(a)
  assert.equal(status(), 'candidate')
  withdraw(a, 0)
  assert.equal(status(), 'corroborated')
  db.exec(readFileSync('worker/schema.sql', 'utf8'))
  assert.equal(status(), 'corroborated')
  assert(!JSON.stringify(rows()).includes(first.excerpt))
})
test('reprints, a second page in one series, a self-check and a starter never supply corroboration', () => {
  for (const [b, settings] of [
    [{ ...second, url: gazette + '1' }, {}],
    [{ ...second, excerpt: 'Reprinted from a local paper. ' + second.excerpt }, {}],
    [{ ...first, url: court, excerpt: 'The captain reported that ' + first.excerpt }, {}],
    [second, { person: 'alice' }],
    [second, { role: 'manual' }],
    [second, { starter: 1 }],
    [second, { share: 0 }],
    [{ ...second, url: 'https://www.rmg.co.uk/collections/objects/rmgc-object-200' }, {}],
  ]) {
    const { add, status } = setup()
    add(first, { person: 'alice' })
    add(b, { role: 'blind', ...settings })
    assert.equal(status(), 'candidate')
  }
})
test('distinct passages from one publication can add different details. Hidden duplicates stay hidden', () => {
  const { add, get, status, withdraw } = setup()
  const prior = add(
    { ...first, field: 'lost', value: '1912', excerpt: 'Clearwater appears on the list of losses for 1912.' },
    { starter: 1 },
  )
  const a = add(first)
  const duplicate = add({ ...second, url: first.url })
  assert.equal(get(prior).points, 0)
  assert.equal(get(a).points, 2)
  assert(!get(duplicate))
  withdraw(a)
  assert(!get(duplicate))
  assert.equal(status(), 'candidate')
})
test('all original cases have claim histories and independent names count on the unnamed cases', () => {
  const { add, get, status } = setup()
  assert.equal(cases.length, 60)
  for (const c of cases) {
    const subject = { ship: c.id, topic: c.date ? 'identity' : 'connection' }
    const id = add({ ...first, field: 'vessel', value: 'SS Clearwater' }, { subject })
    assert.equal(get(id).points, c.date ? 2 : 1)
    add({ ...second, field: 'vessel', value: 'Clearwater' }, { subject, role: 'blind' })
    assert.equal(status(c.id), c.date ? 'corroborated' : 'candidate')
  }
})
test('exposure before a blind report closes includes stopped and concurrent assignments only on that ship', () => {
  for (const [mission, assigned, expected] of [
    [ship + ':check', 1, 'candidate'],
    [ship + ':manual:receipt', 2, 'candidate'],
    [ship + ':check', 3, 'corroborated'],
    [ship + '-other:check', 1, 'corroborated'],
  ]) {
    const { add, status, db } = setup()
    add(first)
    add(second, { role: 'blind', person: 'bob' })
    db.exec("INSERT INTO runs VALUES('old','old','bob','','',1,3,1,1)")
    db.prepare(
      "INSERT INTO work(id,run,person,mission,role,assigned) VALUES('seen','old','bob',?,'extend',?)",
    ).run(mission, assigned)
    assert.equal(status(), expected)
  }
})
test('a different subject, a known collision partner and an unrelated time do not get public credit', () => {
  const { add, db, rows } = setup()
  for (const [subject, anchor, field, value, excerpt] of [
    [
      task,
      'Clearwater',
      'answer',
      first.value,
      'Clearwater sank but her sister ship Aurora was refloated the next morning.',
    ],
    [
      task,
      'Clearwater',
      'answer',
      second.value,
      'In contrast with the lost ship Clearwater, Aurora was refloated the following morning.',
    ],
    [
      { ship: 'loss-19760712', topic: 'identity' },
      '500',
      'vessel',
      'Marceli Nowotko',
      'The ship Marceli Nowotko was then carrying 500 barrels of crude oil.',
    ],
    [
      { ship: 'loss-19760712', topic: 'identity' },
      '500',
      'vessel',
      'Clearwater',
      'The ship Clearwater was then carrying 500 barrels of crude oil.',
    ],
    [
      { ship: 'w:ss-justicia-1918', topic: 'ss-justicia-1918' },
      'Justicia',
      'answer',
      '12:36',
      'At 12:36 Justicia was torpedoed and the tug Sonia took her in tow hours later.',
    ],
  ]) {
    const id = add({ ...first, anchor, field, value, excerpt }, { subject })
    assert.equal(db.prepare('SELECT state FROM evidence WHERE id=?').get(id).state, 'connection missing')
  }
  assert.deepEqual(rows(), [])
})
test('a withdrawn proposal hides all dependent findings and restores them if reshared', () => {
  const subject = { ship: 'p:clearwater', topic: 'refloat' }
  const { add, withdraw, get, rows } = setup()
  const base = add(first, { subject, kind: 'new' })
  const child = add(second, { subject, target: base })
  assert.equal(get(child).predecessor, base)
  withdraw(base)
  assert.deepEqual(rows(), [])
  assert(!get(child))
  withdraw(base, 0)
  assert.equal(get(child).predecessor, base)
})
test('build year and tow time require direct support for the event in the brief', () => {
  const build = { ship, topic: 'build' }
  const year = { field: 'built', value: '1912', anchor: 'Clearwater' }
  assert.equal(classify({ ...year, excerpt: 'Clearwater was built in 1912 at the dock.' }, build).is_main, 1)
  assert.equal(classify({ ...year, excerpt: 'Clearwater saw Aurora built in 1912.' }, build).is_main, 0)
  const falmouth = { ship: 'w:falmouth-1916-62f182a5f09c', topic: 'tow' }
  const tow = { field: 'answer', value: 'taken in tow at 08:30', anchor: 'Falmouth' }
  assert.deepEqual(
    classify({ ...tow, excerpt: 'HMS Falmouth was taken in tow at 08:30 on 20 August 1916.' }, falmouth),
    { claim_type: 'tow_time', claim_value: '08:30', is_main: 1 },
  )
  assert.equal(
    classify({ ...tow, excerpt: 'HMS Falmouth watched Aurora taken in tow at 08:30.' }, falmouth).is_main,
    0,
  )
  assert.equal(
    classify({ ...tow, excerpt: 'HMS Falmouth was taken in tow at 08:30 for the second time.' }, falmouth)
      .is_main,
    0,
  )
})
test('a date, flag or collision partner in the same sentence can belong to a different ship', () => {
  for (const [topic, value, phrase] of [
    ['date', 'sank on 20 July 1918', 'finally sank on 20 July 1918'],
    ['registry', 'the British flag', 'flew the British flag'],
    ['collision', 'USS Angel', 'collided with USS Angel'],
  ]) {
    const claim = (s) =>
      classify({ anchor: 'Clearwater', field: 'answer', value, excerpt: s }, { topic, ship })
    assert.equal(claim('The ferry Clearwater ' + phrase + '.').is_main, 1)
    assert.equal(claim('The ferry Clearwater went missing and Aurora ' + phrase + '.').is_main, 0)
  }
})
