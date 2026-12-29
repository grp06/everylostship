import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { database } from './local.js'
import { ships } from '../worker/impact/questions.js'
import { tasks } from '../worker/volunteer/tasks.js'
import { verificationPage } from '../worker/verification.js'

const mission = 'ship/thistlemor-1909-9d812442a747/log'
const ship = ships.get('saint-mirren-1917-c21655170585')
const subject = 'a'.repeat(32)

function setup(t) {
  const env = { DB: database(), CATALOG: database() }
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const db = env.DB.db
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const get = (path, method = 'GET') => verificationPage(new Request('https://example.org' + path, { method }), env)
  const queue = async (query = '') => (await get('/api/verify' + query)).json()
  return { db, env, get, queue }
}

function donation(db, id, task) {
  db.prepare(`INSERT INTO donation_runs(id,proof,task,started,expires,submitted,outcome,url,locator,summary)
     VALUES(?,?,?,1,2,2,'lead','https://private.invalid','secret-page','private-summary')`)
    .run(id, 'secret-' + id, task)
}

function impact(db, id, source, method = 'gunfire', version = ship.sources[source].version, shared = 1) {
  donation(db, id, 'impact/' + ship.slug)
  db.prepare(`INSERT INTO impact_readings(receipt,slug,source,version,method,day,matched,shared,filed)
     VALUES(?,?,?,?,?,?,1,?,10)`).run(id, ship.slug, source, version, method, source === 'list' ? ship.day : null, shared)
}

function read(db, task, ...answers) {
  answers.forEach((answer, i) => db.prepare('INSERT INTO volunteer_readings VALUES(?,?,?,1,NULL)')
    .run(task.id, String(i).padStart(64, '0'), answer))
}

function coast(db) {
  db.exec(`
    INSERT INTO people VALUES('person','secret','hidden-byline',NULL,1,1);
    INSERT INTO runs VALUES('run','secret','person','','',1,1,1,1);
    INSERT INTO coast_tasks(id,run,question,method,started) VALUES('task','run','cb-barge','press',1);
    INSERT INTO coast_sources VALUES('doc','https://example.org','archive');
    INSERT INTO coast_passages VALUES('passage','doc','sample','[]');
    INSERT INTO coast_notes(id,task,retry,payload_hash,created,state,kind,passage,event,name,gap,dedup,private_json)
      VALUES('${subject}','task','retry','hash',1,'matched','fact','passage','grounding','Winter Finch','outcome','unique',
        '{"excerpt":"private-passage"}');
    INSERT INTO coast_publications(note) VALUES('${subject}');
    INSERT INTO research_items(id,task,question,person,kind,subject,predicate,object,passage,citation,qualification,
      basis,retry,payload_hash,dedup,private_json,created,shared)
      VALUES('first','task','cb-barge','person','claim','${subject}','sinking','2012-10-15','passage',
        'https://example.org/public','incomplete','reader_reported','one','hash','one','{}',1,1);
  `)
}

function catalog(db) {
  db.exec(`
    INSERT INTO people VALUES('volunteer','secret-key','hidden-author',NULL,NULL,1);
    INSERT INTO runs VALUES('catalog','secret-token','volunteer','','',1,1,1,1);
    INSERT INTO preferences VALUES('catalog',1,'discover',NULL);
    INSERT INTO work(id,run,person,mission,role,assigned,finished,verdict,excerpt)
      VALUES('finding','catalog','volunteer','w:batavia-1629:test','manual',1,2,'lead','private-report');
    INSERT INTO evidence(id,ship,field,val,value_key,record,archive,state,fingerprint)
      VALUES('finding','w:batavia-1629','answer','hidden-answer','hidden-answer','https://example.org','archive','text matched','abc');
    INSERT INTO claim_details VALUES('finding','vessel','hidden-answer',1,'one','[]',NULL);
  `)
}

test('empty, read-only queue, CSP, methods and strict filters', async (t) => {
  const { db, get, queue } = setup(t)
  db.exec('PRAGMA query_only=ON')
  assert.deepEqual(await queue(), { total: 0, count: 0, items: [] })
  const page = await get('/verify')
  assert.match(await page.text(), /No checks waiting here/)
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/)
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  for (const path of ['/verify', '/api/verify']) {
    const head = await get(path, 'HEAD')
    assert.equal(head.body, null)
    assert.match(head.headers.get('cache-control'), /no-store/)
    assert.equal((await get(path, 'POST')).status, 405)
    for (const query of ['?q=x&q=y', '?source=toString', '?status=superseded', '?key=x', '?q=' + 'a'.repeat(81)])
      assert.equal((await get(path + query)).status, 400)
  }
  const injection = await get('/verify?q=' + encodeURIComponent('"><script>alert(1)</script>'))
  assert.doesNotMatch(await injection.text(), /<script>alert/)
})

test('public projection ranks disputes, filters across sources and never publishes answers or identities', async (t) => {
  const { db, get, queue } = setup(t)
  coast(db)
  catalog(db)
  donation(db, 'guest', JSON.stringify({ id: mission, question: 'private-question' }))
  impact(db, 'receipt-one', 'list')
  read(db, tasks[0], '1789', '1790')
  read(db, tasks[1], 'unclear', 'unclear', 'unclear')
  db.exec('PRAGMA query_only=ON')
  const { items } = await queue()
  assert.equal(items.length, 6)
  assert.equal(items[0].status, 'disputed')
  assert.equal(items.at(-1).status, 'held')
  const bySource = (source) => items.find((item) => item.source === source)
  assert.equal(bySource('room').action.href, '/volunteer/#review')
  assert.equal(items.at(-1).action.href, '/volunteer/#results/flagged')
  assert.equal(bySource('coast').evidence.href, '/discover/record/cb-barge?subject=' + subject)
  assert.equal(bySource('guest').action.href, '/donate?target=' + mission)
  assert.equal(bySource('catalog').action.href, '/contribute?ship=w%3Abatavia-1629&mode=agent&role=blind')
  assert.equal(bySource('impact').action.href, '/impact?ship=' + ship.slug + '#contribute')
  assert.equal((await queue('?q=FÍNCH+cocoa&source=coast&status=reported')).count, 1)
  assert.equal((await queue('?q=finch&status=checked')).count, 0)
  const html = await (await get('/verify')).text()
  assert.match(html, /Winter Finch/)
  for (const output of [html, JSON.stringify(items)]) {
    assert.doesNotMatch(output, /secret-|private[.-]|hidden-|1789|1790|2012-10-15|receipt-one|gunfire|1917-05-26|39 shells/i)
  }
})

test('peer checks, disputes and withdrawal follow the live published field', async (t) => {
  const { db, queue } = setup(t)
  coast(db)
  assert.equal((await queue()).items[0].status, 'reported')
  db.exec(`INSERT INTO peer_checks VALUES('first','direct','family','match','[]');
    INSERT INTO recognition_refresh VALUES('cb-barge','evidence')`)
  assert.equal((await queue()).items[0].status, 'checked')
  db.exec(`INSERT INTO research_items(id,task,question,person,kind,subject,predicate,object,passage,qualification,
      basis,retry,payload_hash,dedup,private_json,created,shared)
    VALUES('second','task','cb-barge','person','claim','${subject}','sinking','2012-10-16','passage',
      'incomplete','reader_reported','two','hash','two','{}',2,1)`)
  const result = await queue()
  assert.equal(result.count, 1)
  assert.equal(result.items[0].status, 'disputed')
  db.exec("UPDATE research_items SET shared=0 WHERE id='second'")
  assert.equal((await queue()).items[0].status, 'checked')
  db.exec('DELETE FROM coast_publications')
  assert.equal((await queue()).count, 0)
})

test('coastal fields can seek a third record, then leave the queue', async (t) => {
  const { db, queue } = setup(t)
  coast(db)
  db.exec(`INSERT INTO peer_checks VALUES('first','direct','family','match','[]');
    INSERT INTO recognition_refresh VALUES('cb-barge','evidence')`)
  for (const i of [2, 3]) {
    const id = 'claim' + i
    db.prepare('INSERT INTO people VALUES(?,?,?,NULL,?,1)').run(id, id, id, i)
    db.prepare(`INSERT INTO research_items(id,task,question,person,kind,subject,predicate,object,passage,
      qualification,basis,retry,payload_hash,dedup,private_json,created)
      SELECT ?,task,question,?,kind,subject,predicate,object,passage,qualification,basis,?,payload_hash,?,private_json,?
      FROM research_items WHERE id='first'`).run(id, id, id, id, i)
    db.prepare("INSERT INTO peer_checks VALUES(?,'direct',?,?,'[]')").run(id, id, id)
    db.prepare('UPDATE research_items SET shared=1 WHERE id=?').run(id)
    const { items } = await queue()
    assert.deepEqual(items.map((item) => item.status), i === 2 ? ['corroborated'] : [])
  }
})

test('impact uses current opt-in sources only and never treats agreement as another open assignment', async (t) => {
  const { db, queue } = setup(t)
  impact(db, 'stale', 'list', 'gunfire', 'old-edition')
  impact(db, 'private', 'list', 'gunfire', undefined, 0)
  assert.equal((await queue()).count, 0)
  impact(db, 'first', 'list')
  assert.equal((await queue()).items[0].status, 'checked')
  impact(db, 'second', 'check')
  assert.equal((await queue()).count, 0)
  db.exec("UPDATE impact_readings SET method='mine' WHERE receipt='second'")
  const item = (await queue()).items[0]
  assert.equal(item.status, 'disputed')
  assert.match(item.action.href, /^\/library\?q=/)
  db.exec("UPDATE impact_readings SET hidden=11,reason='withdrawn'")
  assert.equal((await queue()).count, 0)
})

test('dismissed leads, archived readings and withdrawn catalog clues leave the queue', async (t) => {
  const { db, queue } = setup(t)
  donation(db, 'a', JSON.stringify({ id: mission }))
  donation(db, 'b', JSON.stringify({ id: mission + 'extra' }))
  catalog(db)
  read(db, tasks[0], 'unclear')
  assert.equal((await queue()).count, 3)
  db.exec("UPDATE donation_runs SET reviewed='dismiss' WHERE id='a'; UPDATE evidence SET withdrawn=1")
  db.prepare('INSERT INTO volunteer_reopens VALUES(?,1,?,1)').run(tasks[0].id, subject)
  assert.equal((await queue()).count, 0)
})

test('catalog lookups use the ship index and exclude non-public or corroborated claims', async (t) => {
  const { db, queue, env } = setup(t)
  catalog(db)
  const prepare = env.DB.prepare
  const plans = []
  env.DB.prepare = (sql) => {
    if (sql.includes('FROM claim_progress')) {
      const rows = db.prepare('EXPLAIN QUERY PLAN ' + sql).all('w:batavia-1629')
      plans.push(...rows.map((r) => r.detail))
    }
    return prepare(sql)
  }
  db.exec('UPDATE preferences SET share=0')
  assert.equal((await queue()).count, 0)
  db.exec("UPDATE preferences SET share=1; UPDATE work SET verdict='challenges'")
  assert.equal((await queue()).items[0].status, 'disputed')
  assert.ok(plans.some((detail) => /SEARCH e USING INDEX evidence_ship .*ship=/.test(detail)))
  db.exec(`
    UPDATE work SET verdict='lead';
    INSERT INTO people VALUES('other','other-key','other-author',NULL,NULL,1);
    INSERT INTO runs VALUES('second','second-token','other','','',1,1,1,1);
    INSERT INTO preferences VALUES('second',1,'blind',NULL);
    INSERT INTO work(id,run,person,mission,role,assigned,finished,verdict)
      VALUES('new','second','other','w:batavia-1629:test','blind',3,4,'supports');
    INSERT INTO evidence(id,ship,field,val,value_key,record,archive,state,fingerprint)
      VALUES('new','w:batavia-1629','answer','hidden-answer','hidden-answer','https://example.com','other','text matched','def');
    INSERT INTO claim_details VALUES('new','vessel','hidden-answer',1,'two','[]',NULL);
  `)
  assert.equal((await queue()).count, 0)
})

test('failure to load a projection does not expose database errors or imply an empty queue', async (t) => {
  const { get, env } = setup(t)
  env.DB.prepare = () => { throw Error('internal database details') }
  const response = await get('/api/verify')
  assert.equal(response.status, 503)
  assert.doesNotMatch(await response.text(), /internal/)
})

// Serve the real page and assets entirely in memory, without router changes.
if (process.env.VERIFICATION_UI === '1') test('mobile and desktop filtering with the page CSP', async (t) => {
  const { chromium } = await import('playwright-core')
  const { db, get } = setup(t)
  coast(db)
  catalog(db)
  donation(db, 'guest', JSON.stringify({ id: mission }))
  read(db, tasks[0], '1789', '1790')
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://example.org') return route.abort()
    if (url.pathname === '/verify') {
      const response = await get(url.pathname + url.search)
      return route.fulfill({ headers: Object.fromEntries(response.headers), body: await response.text() })
    }
    return route.fulfill({ path: 'public' + url.pathname })
  })
  await page.goto('https://example.org/verify')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width)
  }
  await page.getByRole('searchbox').fill('finch')
  assert.equal(await page.locator('li:visible').count(), 1)
  await page.locator('[name=status]').selectOption('disputed')
  assert.ok(await page.locator('#empty').isVisible())
  await page.reload()
  assert.ok(await page.locator('#empty').isVisible())
  await page.locator('#reset').click()
  assert.equal(await page.locator('li:visible').count(), 4)
  assert.deepEqual(errors, [])
})

test('a published contradiction stands on its own, with a read-only assignment preview', async (t) => {
  const { env, db, get, queue } = setup(t)
  const slug = 'malmi-1979-10ff53a41266'
  const id = 'ship/' + slug + '/voyage'
  env.CATALOG.db.prepare("INSERT INTO wrecks VALUES (?,'Malmi',1979,'Baltic Sea','Ship','malmi','{}')").run(slug)
  const [question] = (await queue('?status=disputed&source=guest')).items
  assert.equal(question.title, 'Where was Malmi bound?')
  assert.equal(question.preview.href, '/api/donate/preview?target=' + id)
  assert.match(question.detail, /different routes/)
  assert.doesNotMatch(JSON.stringify(question), /Koverhar|Turku|awaits review/i)
  assert.match(await (await get('/verify')).text(), /Preview assignment/)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
  donation(db, 'one', JSON.stringify({ id }))
  const current = async () => (await queue('?q=malmi')).items
  assert.equal((await current()).length, 1)
  assert.match((await current())[0].detail, /lead awaits review/)
  db.exec("UPDATE donation_runs SET reviewed='dismiss'")
  assert.deepEqual(await current(), [question])
})
