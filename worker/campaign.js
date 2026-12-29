import { historyFor } from './histories/store.js'
import { recheck, revisitDue } from './campaign-check.js'
import { sanctuaryReceipt } from './campaign-lakes.js'
import { library, questionID, keyBySlug, fromLibrary, priorityDeck, link } from './campaign-index.js'
import {
  briefForTask,
  citationPage,
  issueSummary,
  overview,
  direction,
  loadBrief,
  routeOrder,
  failures,
  qualifications,
  unknown,
} from './campaign-brief.js'
import { preparedSource, receipt } from './campaign-prose.js'
import { dailyLimit } from './open-sources.js'
import { inquiryReceipt } from './campaign-inquiry.js'
import { publish } from './coast.js'

const age = 15 * 60000
const canonical = (obj) => JSON.stringify(obj, Object.keys(obj).sort())
function allowed(ctx, keys, help) {
  ctx.check(
    Object.keys(ctx.b).every((k) => keys.includes(k)),
    help || 'Unexpected field.',
  )
}
const specificity = 'Use one opportunity key, one catalog slug, a library region or the priority deck.'
const conditions =
  'Broad incident areas from the words of a historical account only. No precise wreck sites. Keep disagreements visible and separate.'
export async function start(ctx) {
  const { one, b, person, env, digest, uuid, q, data, check } = ctx
  allowed(ctx, ['key', 'slug', 'mission', 'area', 'share', 'blind', 'checkSources', 'minutes', 'limit'])
  const { share = false, blind = false, checkSources = false, minutes = 30, limit = 2 } = b
  check(
    typeof share === 'boolean' &&
      typeof blind === 'boolean' &&
      typeof checkSources === 'boolean' &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= 6 &&
      [15, 30, 60, 120].includes(minutes),
    'Invalid campaign settings.',
  )
  check(
    !checkSources || dailyLimit(env),
    'Third-party checks disabled. Start without external checks or try again later.',
  )
  check(
    [b.key, b.slug, b.area].filter((x) => x !== undefined).length <= 1 && (b.area === undefined || !!b.area),
    specificity,
  )
  const key = b.slug !== undefined ? await keyBySlug(ctx, b.slug) : b.key
  const ship = key !== undefined ? await fromLibrary(ctx, key) : null
  if (!ship) await priorityDeck(ctx, b.area)
  let intended = key ? 'specific' : b.area ? 'region' : 'priority'
  if (b.mission !== undefined) {
    check(ship && !blind && typeof b.mission === 'string', 'Choose one named ship and an informed search.')
    const history = await historyFor(env, ship.slug)
    check(history?.tasks.some(t => t.id === b.mission), 'This ship does not have that research task.')
    intended = 'history/' + b.mission
  }
  const id = uuid(),
    token = 'els_a_' + uuid(),
    now = Date.now(),
    expires = now + 60000 * minutes
  const target = key ? questionID(key) : null
  const [insert] = await env.DB.batch([
    q(
      `INSERT INTO runs(id,token,person,area,ship,started,expires,allowance)
  SELECT ?,?,?,?,'',?,?,? WHERE (SELECT count(*) FROM runs WHERE person=? AND stopped=0 AND expires>?)<4`,
      id,
      await digest(token),
      person.id,
      library,
      now,
      expires,
      limit,
      person.id,
      now,
    ),
    q(
      `INSERT INTO preferences(run,share,mode,target) SELECT id,?,'campaign',? FROM runs WHERE id=?`,
      +share,
      target,
      id,
    ),
    q(
      `INSERT INTO campaign_scopes SELECT id,?,?,?,?,? FROM runs WHERE id=?`,
      key ?? null,
      b.area || null,
      intended,
      +blind,
      +checkSources,
      id,
    ),
    ...(checkSources ? [q('INSERT INTO source_consent SELECT id FROM runs WHERE id=?', id)] : []),
  ])
  check(insert.meta.changes === 1, 'Stop a previous search first.', 409)
  return data(
    {
      id,
      key: token,
      mode: 'campaign',
      expires,
      limit,
      minutes,
      share,
      blind,
      checkSources,
      subject: key || null,
      area: b.area || null,
      next: '/api/next',
      submit: '/api/campaign/file',
      visibility: share ? 'public matched records' : 'private',
      notice: 'One expiring grant. Use only on this origin. Stop or withdraw in your notebook.',
    },
    201,
  )
}

// The catalog binding never sees credentials. The research binding receives
// only stable public keys. Filter the chosen deck before taking a lease. A
// private attempt never consumes a public slot or moves the research queue.
export async function deckFor(ctx, scope, who) {
  const rows = await priorityDeck(ctx, scope.area)
  const now = Date.now()
  // Read the deck once. A busy region cannot evict another region's
  // disputes, prior contributors or public leases. Start the smaller
  // lookups at the expiry / person indexes rather than probing every
  // card for each reader. Set deduplication below lets the live query use
  // the expiry index. The write still checks the lease atomically.
  const deck = JSON.stringify(rows.map((row) => questionID(row.key)))
  const [{ results: live }, { results: opened }, { results: prior }, { results: mine }] =
    await ctx.env.DB.batch([
      ctx.q(
        `SELECT question FROM campaign_live
      WHERE public=1 AND expires>? AND deadline>?`,
        now,
        now,
      ),
      ctx.q(
        `SELECT p.question,p.checked,p.backed,p.citations,p.disputed FROM json_each(?) j
      CROSS JOIN campaign_progress p ON p.question=j.value WHERE p.citations>0`,
        deck,
      ),
      ctx.q(
        `SELECT DISTINCT t.question FROM runs r CROSS JOIN coast_tasks t ON r.id=t.run
      WHERE r.person=? AND r.area=? AND (r.started>? OR r.id=?)`,
        who || '',
        library,
        now - 3 * 86400000,
        scope.run || '',
      ),
      ctx.q(`SELECT question FROM campaign_support WHERE person=?`, who || ''),
    ])
  const p = new Map(opened.map((x) => [x.question, x]))
  const unavailable = new Set([...live, ...prior, ...mine].map((x) => x.question))
  const fresh = rows.filter((x) => !unavailable.has(questionID(x.key)))
  // Use public evidence to trigger one test or reconciliation. Give untouched
  // cases space in every batch. Attempts alone can never outrank a fresh case.
  const turn = who
    ? parseInt((await ctx.digest(who + ':' + Math.floor(now / 1800000))).slice(0, 6), 16)
    : Math.floor(now / 1800000)
  return rankQuestions(fresh, p, turn, !!who)
}

// Mix work one round at a time. Rotating inside each lane gives a sparse
// dispute the same chance of being seen as a large pool of new cases.
// The public deck keeps an open dispute first. Actual grants vary the
// first lane so new work, second readings and shared leads can all start.
export function rankQuestions(rows, progress, turn, personal) {
  const disputes = [],
    checks = [],
    leads = [],
    fresh = [],
    completed = []
  for (const row of rows) {
    const p = progress.get(questionID(row.key))
    if (p?.disputed) disputes.push(row)
    else if (p?.checked && !p.backed) checks.push(row)
    else if (p?.checked) completed.push(row)
    else if (p?.citations) leads.push(row)
    else fresh.push(row)
  }
  const buckets = (personal ? [fresh, disputes, checks, leads] : [disputes, checks, fresh, leads]).filter(
    (group) => group.length,
  )
  const head = personal && buckets.length ? turn % buckets.length : 0
  const ordered = buckets.slice(head).concat(buckets.slice(0, head))
  const out = []
  const height = Math.max(0, ...buckets.map((lane) => lane.length))
  // Once every bucket has had a turn, advance one card in each bucket.
  // A simple turn % length would starve some cards on the first draw
  // whenever a common divisor links the number of buckets and cards.
  const start = personal ? Math.floor(turn / (buckets.length || 1)) : turn
  for (let i = 0; i < height; i++) {
    for (const lane of ordered) {
      if (i < lane.length) out.push(lane[(start + i) % lane.length])
    }
  }
  for (let j = 0; j < completed.length; j++) out.push(completed[(turn + j) % completed.length])
  return out
}

const active = `SELECT t.id task,t.question,t.method lane,c.snapshot,c.brief,a.purpose,a.expires,a.stamp,a.revision,a.blind,a.public
 FROM coast_tasks t JOIN campaign_cases c ON c.question=t.question JOIN campaign_assignments a ON a.task=t.id
 WHERE t.run=? AND t.finished IS NULL`

async function claim(ctx, scope, key) {
  const { env, q, r, settings, uuid, one, all, digest, check } = ctx
  const question = questionID(key),
    subject = await loadBrief(ctx, key)
  const snapshot = JSON.stringify(subject),
    edition = await digest(
      JSON.stringify([
        subject.key,
        subject.slug,
        subject.editions,
        subject.year,
        subject.vessel,
        subject.catalogDate,
        subject.craft,
        subject.ambiguous,
        subject.uncertain,
        subject.caution,
        subject.focus,
      ]),
    )
  const pinned = await one('SELECT edition FROM campaign_cases WHERE question=?', question)
  if (pinned && pinned.edition !== edition) {
    check(
      !scope.subject,
      'The library edition changed. This record is paused for reconciliation. Choose another record.',
      409,
    )
    return null
  }
  const p = await one('SELECT * FROM campaign_progress WHERE question=?', question)
  const attempts = await all(
    `SELECT route,count(DISTINCT outcome) tried FROM campaign_activity
  WHERE question=? GROUP BY route`,
    question,
  )
  // Verification of an existing reading remains blind. A checked link
  // with no answer needs an open second retrieval before there is a reading.
  const revisit =
    !scope.blind &&
    p?.citations &&
    !p.checked &&
    !subject.ambiguous &&
    !subject.uncertain &&
    (await one('SELECT 1 FROM campaign_followup WHERE question=? AND person<>? LIMIT 1', question, r.person))
  const purpose = revisit ? 'follow' : direction(subject, p)
  const blind = !!scope.blind || purpose === 'check'
  const order = routeOrder(subject, purpose, attempts)
  const task = uuid(),
    stamp = uuid(),
    now = Date.now(),
    expires = Math.min(r.expires, now + age)
  const prompt = subject.vessel + ' · ' + subject.year + ' · ' + subject.question
  const share = +settings.share
  const batch = [
    q(
      'INSERT OR IGNORE INTO coast_questions(id,place,prompt,first_year,last_year) VALUES(?,?,?,?,?)',
      question,
      library,
      prompt,
      subject.year,
      subject.year,
    ),
    q(
      `INSERT OR IGNORE INTO campaign_cases(question,brief,slug,vessel,year,catalog_date,focus,edition,snapshot)
    SELECT id,?,?,?,?,?,?,?,? FROM coast_questions WHERE id=? AND place=?`,
      key,
      subject.slug,
      subject.vessel,
      subject.year,
      subject.catalogDate,
      subject.focus,
      edition,
      snapshot,
      question,
      library,
    ),
    // Retire only this reader's expired work. Other owners' private lanes are
    // not exposed or used to throttle the queue.
    q(
      `UPDATE coast_tasks SET finished=?,outcome='expired' WHERE run=? AND finished IS NULL
     AND id IN(SELECT task FROM campaign_assignments WHERE expires<=?)`,
      now,
      r.id,
      now,
    ),
    q(
      `INSERT OR IGNORE INTO coast_tasks(id,run,question,method,started)
   SELECT ?,a.id,c.question,l.value,? FROM campaign_cases c JOIN runs a ON a.id=? JOIN json_each(?) l
   WHERE c.question=? AND c.edition=? AND a.stopped=0 AND a.expires>?
   AND (SELECT count(*) FROM coast_tasks WHERE run=a.id)<a.allowance
   AND NOT EXISTS(SELECT 1 FROM coast_tasks t WHERE t.run=a.id AND (t.finished IS NULL OR t.method=l.value))
   AND NOT EXISTS(SELECT 1 FROM coast_tasks t WHERE t.question=c.question AND t.run=a.id AND t.finished IS NOT NULL)
   AND NOT EXISTS(SELECT 1 FROM campaign_live n WHERE n.question=c.question AND n.expires>? AND n.deadline>? AND
    (n.person=a.person OR (? AND n.public AND (n.lane=l.value OR ?))))
   AND (NOT ? OR (SELECT count(*) FROM campaign_live n WHERE n.question=c.question
     AND n.public AND n.expires>? AND n.deadline>?)<3)
   AND (? OR ? OR NOT EXISTS(SELECT 1 FROM campaign_support x WHERE x.question=c.question AND x.person=a.person))
   AND coalesce((SELECT revision FROM campaign_progress WHERE question=c.question),0)=?
   ORDER BY l.key LIMIT 1`,
      task,
      now,
      r.id,
      JSON.stringify(order),
      question,
      edition,
      now,
      now,
      now,
      share,
      +!scope.subject,
      share,
      now,
      now,
      +!!scope.subject,
      +!share,
      p?.revision || 0,
    ),
    q(
      `INSERT OR IGNORE INTO campaign_assignments
    SELECT id,question,method,?,?,?,?,?,? FROM coast_tasks WHERE id=? AND run=? AND finished IS NULL`,
      purpose,
      expires,
      stamp,
      p?.revision || 0,
      +blind,
      share,
      task,
      r.id,
    ),
  ]
  await env.DB.batch(batch)
  return one(active, r.id)
}

async function next(ctx) {
  const { check, one, r, data, b, all } = ctx
  allowed(ctx, [])
  const scope = await one('SELECT * FROM campaign_scopes WHERE run=?', r.id)
  check(scope, 'Campaign expired.', 409)
  const now = Date.now()
  const existing = await one(active, r.id)
  if (existing?.expires > now) return briefForTask(ctx, existing, scope.intended)
  if (existing)
    await ctx.run(
      "UPDATE coast_tasks SET finished=?,outcome='expired' WHERE id=? AND finished IS NULL",
      now,
      existing.task,
    )
  const counts = await one('SELECT count(*) n FROM coast_tasks WHERE run=?', r.id)
  if (counts.n >= r.allowance || (scope.subject && counts.n)) return data({ done: true, completed: counts.n })
  // Ranking is only a suggestion. Other runs can take the entire head
  // after the read but before the atomic claim, especially on a small area.
  // Refresh the whole eligible question set after a collision. A failed
  // attempt never advances the grant or starts any source inspection.
  const skipped = new Set()
  const rounds = scope.subject ? 1 : 3
  for (let round = 0; round < rounds; round++) {
    const options = scope.subject ? [{ key: scope.subject }] : await deckFor(ctx, scope, r.person)
    const remaining = options.filter((o) => !skipped.has(o.key))
    if (!remaining.length) break
    // Take the first fair pick, then probe different parts of the rest
    // of the ranked deck with a per-session offset. Replays are stable
    // through the active lease, regardless of this disposable read hint.
    const spreading =
      remaining.length > 1 && round > 0 ? parseInt((await ctx.digest(r.id + '|' + round)).slice(0, 8), 16) : 0
    const take = round === 0 ? 2 : 3
    for (let i = 0; i < Math.min(take, remaining.length); i++) {
      const index = i === 0 || !spreading ? i : 1 + ((spreading + i - 1) % (remaining.length - 1))
      const key = remaining[index].key
      skipped.add(key)
      const task = await claim(ctx, scope, key)
      if (task) {
        try {
          await revisitDue(ctx, task)
        } catch {
          // Retry on a later assignment without blocking the reader.
        }
        return briefForTask(ctx, task, scope.intended)
      }
    }
    const repeat = await one(active, r.id)
    if (repeat) return briefForTask(ctx, repeat, scope.intended)
    if (scope.subject || remaining.length <= take) break
  }
  return data({
    done: false,
    busy: true,
    retrySeconds: 65,
    reason: scope.subject
      ? 'This question has all available checks in progress. Try again later.'
      : 'The deck changed. Retry or choose another record.',
  })
}

export async function campaign(ctx) {
  const { path, person, query, data, check, r } = ctx
  if (query) {
    if (path === '/api/campaign/brief') {
      check([...query].length === 1, 'Choose a single question or ship.')
      const key = query.has('slug') ? await keyBySlug(ctx, query.get('slug')) : query.get('key')
      const brief = await loadBrief(ctx, key)
      const record = await overview(ctx, brief)
      const history = await historyFor(ctx.env, brief.slug)
      if (history?.tasks.length) record.missions = history.tasks
      return data(record)
    }
    if (path === '/api/campaign/citations') return citationPage(ctx)
    if (path === '/api/campaign/recent') return recent(ctx)
    if (path === '/api/campaign/queue') return queue(ctx)
  }
  if (person && path === '/api/campaign/check') {
    allowed(ctx, ['id'])
    return recheck(ctx)
  }
  if (person && path === '/api/campaign/start') return start(ctx)
  if (person && path === '/api/campaign/me') return mine(ctx)
  if (person && path === '/api/campaign/share') return visibility(ctx)
  if (r && path === '/api/next') return next(ctx)
  if (r && path === '/api/campaign/file') return file(ctx)
  check(false, 'Unknown campaign action.', 404)
}

function assertShape(ctx) {
  const { b, check } = ctx
  allowed(
    ctx,
    ['assignment', 'stamp', 'url', 'excerpt', 'qualification', 'section', 'outcome'],
    'Unexpected field. Include assignment and stamp. Add just one set of fields: url + excerpt + qualification, url + section, or outcome alone. Omit unused keys entirely.',
  )
  check(
    typeof b.assignment === 'string' &&
      /^[a-f0-9]{32}$/.test(b.assignment) &&
      typeof b.stamp === 'string' &&
      /^[a-f0-9]{32}$/.test(b.stamp),
    'Supply assignment and stamp from /api/next.',
  )
  if (Object.hasOwn(b, 'outcome')) {
    check(
      failures.includes(b.outcome) && Object.keys(b).length === 3,
      'Choose a search outcome without any other answer fields.',
    )
    return
  }
  if (Object.hasOwn(b, 'section')) {
    check(
      ['occurrence', 'wrecked', 'reference'].includes(b.section) &&
        Object.keys(b).length === 4 &&
        typeof b.url === 'string',
      'For a section send only assignment, stamp, url and section (reference, occurrence or wrecked). Omit excerpt and qualification.',
    )
    return
  }
  check(
    qualifications.includes(b.qualification) && typeof b.excerpt === 'string' && typeof b.url === 'string',
    'Supply url, one complete excerpt and its qualification, or one outcome.',
  )
}

function filingGuidance(item) {
  if (item.paused && item.visible)
    return 'This citation remains in the history. Its source changed. The original fields and credit are suspended. Read the current document and look for independent evidence.'
  if (item.shared && !item.visible)
    return 'This shared filing is suppressed. Check the current public record before searching again. Do not submit the same document for a second vote.'
  if (item.uses_prior)
    return 'The publisher credits an earlier record. This is a lead with no vote or credit. Look for the original account and check it separately.'
  return item.outcome === 'unmatched'
    ? 'Server could not reproduce the passage. This is a private lead only. An unreadable URL is not proof of an invention.'
    : item.method === 'alaska-annual'
      ? 'The annual has a named entry under a date in the target year. Read the whole entry, then seek an independent report. This link supports no fields or points.'
      : item.method === 'thunderbay'
        ? 'NOAA prints a Wrecked day. It cannot date a particular stage. Check the original logs and independent accounts.'
        : item.method === 'wisconsin'
          ? 'The Wisconsin ship history includes a dated Final Voyage. Confirm which event it describes. It earns no claims or points.'
          : item.confidence === 'reference'
            ? 'The document includes the name, year and a casualty in one paragraph. These may refer to different events. Reopen it to check the details. No claims or points.'
            : item.method === 'maib'
              ? item.counted
                ? 'The authority prints this date of occurrence. Distinguish the time of each stage, the date of loss and publication. The catalog and the inquiry have one source. Seek a separately composed account.'
                : 'The report could be located but does not establish one incident for this ship. Verify its role and distinguish namesakes.'
              : item.counted
                ? 'A dated reading is evidence about one incident. Another publication must be checked separately.'
                : item.confidence
                  ? 'The words were located. The typed readings have no independent vote. Never treat a matched passage as proof.'
                  : unknown
}

export async function statusFor(ctx, task, payload, duplicate) {
  const { r, settings, one, check } = ctx
  const item = await one(
    `SELECT c.note,c.payload,c.outcome,c.completed,a.revision,t.question,
  x.confidence,x.claims,x.series,x.method,n.state,n.gap,json_extract(n.private_json,'$.snapshotDay') snapshot_day,
  json_extract(n.private_json,'$.usesPrior') uses_prior,
  (SELECT h.paused FROM campaign_checks h JOIN campaign_public v ON v.note=h.item WHERE h.item=c.note) paused,
  EXISTS(SELECT 1 FROM coast_publications v WHERE v.note=c.note) shared,
  EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=c.note) visible,
  EXISTS(SELECT 1 FROM campaign_support v WHERE v.item=c.note) counted,
  p.points,p.rule,coalesce(w.revision,0) current,s.brief
  FROM campaign_reports c JOIN campaign_assignments a ON a.task=c.task
  JOIN coast_notes n ON n.id=c.note JOIN coast_tasks t ON t.id=c.task
  JOIN campaign_cases s ON s.question=t.question LEFT JOIN campaign_receipts x ON x.note=n.id
  LEFT JOIN recognition_awards p ON p.item=c.note AND p.slot GLOB 'campaign:*'
  LEFT JOIN campaign_progress w ON w.question=t.question
  WHERE t.run=? AND t.id=?`,
    r.id,
    task,
  )
  if (!item) return null
  check(item.payload === payload, 'This assignment already has a different final report.', 409)
  return {
    done: true,
    id: item.note,
    assignment: task,
    completed: item.completed,
    replay: !!duplicate,
    outcome: item.outcome,
    confidence: item.confidence || null,
    method: item.method || null,
    ...(item.snapshot_day ? { snapshotDay: item.snapshot_day } : {}),
    signals: item.claims && !(item.paused && item.visible) ? JSON.parse(item.claims) : undefined,
    ...(item.paused && item.visible ? { sourceChange: item.paused } : {}),
    shared: !!item.shared,
    visible: !!item.visible,
    counted: !!item.counted,
    credit: item.rule ? { rule: item.rule, points: item.points } : null,
    scope: !settings.share
      ? 'private run'
      : item.visible
        ? 'visible'
        : item.shared
          ? 'duplicate or withdrawn dependency'
          : 'private',
    record: link(item.brief),
    currentRevision: item.current,
    filedAgainst: item.revision,
    guidance: filingGuidance(item),
    next: '/api/next',
  }
}

// Internal reference digests are never returned, even to the contributor.
function logDetails(payload) {
  const details = JSON.parse(payload)
  delete details.roots
  return details
}

async function file(ctx) {
  const { one, b, r, check, data, digest, uuid } = ctx
  assertShape(ctx)
  const payload = await digest(canonical(b))
  const prior = await statusFor(ctx, b.assignment, payload, true)
  if (prior) return data(prior)
  const task = await one(active, r.id)
  if (!task || task.task !== b.assignment) {
    // A concurrent commit can fall between the first lookup and this read.
    const saved = await statusFor(ctx, b.assignment, payload, true)
    if (saved) return data(saved)
  }
  const now = Date.now()
  check(
    task && task.task === b.assignment && task.stamp === b.stamp && task.expires > now,
    'Expired, stopped or mismatched assignment.',
    409,
  )
  const brief = JSON.parse(task.snapshot)
  // Validate without holding a lease or opening anything. Each isolate can
  // serve unrelated readers and each database can have several isolates.
  if (b.section === 'reference')
    check(
      !brief.ambiguous && !brief.uncertain,
      'File a passage or search outcome until this catalog identity is clear.',
    )
  const source =
    b.outcome || ['occurrence', 'wrecked'].includes(b.section) ? null : preparedSource(ctx, brief, b)
  const owner = uuid()
  const held = await ctx.run(
    `INSERT INTO campaign_intake(task,owner,payload,expires)
     SELECT a.task,?,?,? FROM campaign_assignments a JOIN coast_tasks t ON t.id=a.task
     JOIN runs r ON r.id=t.run WHERE a.task=? AND t.run=? AND a.stamp=?
     AND t.finished IS NULL AND r.stopped=0 AND a.expires>? AND r.expires>?
     ON CONFLICT(task) DO UPDATE SET owner=excluded.owner,payload=excluded.payload,expires=excluded.expires
     WHERE campaign_intake.expires<=?`,
    owner,
    payload,
    now + 60000,
    b.assignment,
    r.id,
    b.stamp,
    now,
    now,
    now,
  )
  if (!held.meta.changes) {
    // An exact delivery racing a final commit may receive its original answer.
    // Bound polling tightly so an unavailable publisher cannot occupy a Worker.
    const lease = await one('SELECT payload FROM campaign_intake WHERE task=?', b.assignment)
    if (lease?.payload === payload) {
      for (const wait of [55, 155, 350, 680]) {
        await new Promise((done) => setTimeout(done, wait))
        const saved = await statusFor(ctx, b.assignment, payload, true)
        if (saved) return data(saved)
      }
    } else {
      const saved = await statusFor(ctx, b.assignment, payload, true)
      if (saved) return data(saved)
    }
    check(
      false,
      'Another filing is in progress or this assignment stopped. Retry the identical request in a minute. Check My log if needed.',
      409,
    )
  }
  try {
    const evidence = b.outcome
      ? null
      : b.section === 'occurrence'
        ? await inquiryReceipt(ctx, brief, b)
        : b.section === 'wrecked'
          ? await sanctuaryReceipt(ctx, brief, b)
          : await receipt(ctx, payload, brief, source)
    return await recordFile(ctx, task, brief, payload, evidence, owner)
  } catch (error) {
    // A failed parser or D1 batch leaves the task open for a corrected request.
    // A missing cleanup is bounded by the short lease. A replacement owns itself.
    try {
      await ctx.run('DELETE FROM campaign_intake WHERE task=? AND owner=?', task.task, owner)
    } catch {
      // Keep the original status. A D1 error cannot replace the filing error
      // and the lease still expires if cleanup is unavailable.
    }
    throw error
  }
}

async function recordFile(ctx, task, brief, payload, evidence, owner) {
  const { b, r, settings, check, data, digest, env, q, uuid } = ctx
  const qn = task.question
  const attempt = !!b.outcome
  const outcome = attempt ? b.outcome : !evidence ? 'unmatched' : evidence.confidence
  const mode = attempt ? 'attempt' : evidence ? 'fact' : 'attempt'
  const state = attempt ? 'coverage' : evidence ? 'matched' : 'private lead'
  const reason = attempt
    ? 'Search ended without a usable passage.'
    : outcome === 'reference'
      ? 'Open this source and check whether the ship and casualty belong together. A reference is a search aid only.'
      : evidence
        ? 'Test the date, the subject and the stage in an independent account.'
        : 'The server could not reproduce the passage.'
  const signature = await digest(
    JSON.stringify([
      'campaign-v1',
      qn,
      ...(evidence
        ? [outcome === 'reference' ? 'lookup' : 'citation', evidence.document]
        : attempt
          ? ['attempt', task.lane, outcome]
          : ['unchecked', task.task]),
    ]),
  )
  const passage = evidence ? await digest(JSON.stringify([evidence.source, '', evidence.fingerprint])) : null
  const note = uuid()
  const privateJSON = JSON.stringify({
    kind: mode,
    assignment: b.assignment,
    outcome,
    qualification: b.qualification || null,
    excerpt: evidence ? (evidence.excerpt ?? b.excerpt.trim()) : '',
    url: evidence?.citation || null,
    reason,
    route: task.lane,
    checked: !!evidence,
    ...(evidence?.snapshotDay ? { snapshotDay: evidence.snapshotDay } : {}),
    ...(evidence?.usesPrior ? { usesPrior: true } : {}),
    ...(evidence?.roots?.length ? { roots: evidence.roots } : {}),
  })
  const time = Date.now()
  const ok = `SELECT 1 FROM coast_tasks t JOIN runs r ON r.id=t.run
    JOIN campaign_assignments a ON a.task=t.id WHERE t.id=? AND t.run=? AND t.finished IS NULL
    AND r.stopped=0 AND a.expires>? AND r.expires>? AND a.stamp=?
    AND EXISTS (SELECT 1 FROM campaign_intake i WHERE i.task=t.id AND i.owner=? AND i.expires>?)`
  const guard = [task.task, r.id, time, time, task.stamp, owner, time]
  const batch = []
  if (evidence) {
    batch.push(
      q(
        `INSERT OR IGNORE INTO coast_sources(id,record,archive)
      SELECT ?,?,? WHERE EXISTS(${ok})`,
        evidence.source,
        evidence.citation,
        evidence.archive,
        ...guard,
      ),
      q(
        `INSERT OR IGNORE INTO coast_passages(id,source,fingerprint,sequences)
      SELECT ?,?,?,? WHERE EXISTS(${ok})`,
        passage,
        evidence.source,
        evidence.fingerprint,
        evidence.sequences,
        ...guard,
      ),
    )
  }
  const values = [
    note,
    task.task,
    'campaign',
    payload,
    time,
    state,
    mode,
    passage,
    evidence?.citation || null,
    null,
    evidence ? 'mention' : null,
    null,
    null,
    evidence ? brief.vessel : null,
    reason,
    attempt ? b.outcome : evidence ? 'found' : 'partial',
    signature,
    privateJSON,
  ]
  batch.push(
    q(
      `INSERT OR IGNORE INTO coast_notes(id,task,retry,payload_hash,created,state,kind,passage,citation,origin,event,event_date,craft,name,gap,outcome,dedup,private_json)
 SELECT ${values.map(() => '?').join()} WHERE EXISTS(${ok})`,
      ...values,
      ...guard,
    ),
  )
  if (evidence)
    batch.push(
      q(
        `INSERT INTO campaign_receipts(note,question,document,series,event,confidence,method,version,content,quote,overlap,claims)
    SELECT id,?,?,?,?,?,?,?,?,?,?,? FROM coast_notes WHERE id=? AND task=?`,
        qn,
        evidence.document,
        evidence.series,
        evidence.event,
        evidence.confidence,
        evidence.method,
        evidence.version,
        evidence.content,
        evidence.quote,
        evidence.overlap,
        JSON.stringify(evidence.claims),
        note,
        task.task,
      ),
    )
  if (attempt)
    batch.push(
      q(
        `INSERT INTO campaign_attempts(task,question,route,outcome,at,note)
     SELECT task,?,?,?,?,id FROM coast_notes WHERE id=? AND task=?`,
        qn,
        task.lane,
        outcome,
        time,
        note,
        task.task,
      ),
    )
  batch.push(
    q(
      `INSERT INTO campaign_reports(task,note,payload,outcome,completed)
    SELECT task,id,?,?,? FROM coast_notes WHERE id=? AND task=?`,
      payload,
      outcome,
      time,
      note,
      task.task,
    ),
    q(
      `UPDATE coast_tasks SET finished=?,outcome=?,gap=?,report_hash=?
   WHERE id=? AND finished IS NULL AND EXISTS(SELECT 1 FROM campaign_reports WHERE task=coast_tasks.id AND note=?)`,
      time,
      attempt ? b.outcome : evidence ? 'found' : 'partial',
      reason,
      payload,
      task.task,
      note,
    ),
  )
  if (settings.share && (evidence || attempt)) batch.push(publish(ctx, note, r.person))
  batch.push(q('DELETE FROM campaign_intake WHERE task=? AND owner=?', task.task, owner))
  const changes = await env.DB.batch(batch)
  // A newly filed conflicting account at the exact same public URL is
  // a reason to compare the *old* sentence immediately. Never rely on the
  // filing itself. Reopen only after the filing is committed and visible.
  if (settings.share && task.public && evidence?.confidence === 'reading' && changes.at(-2).meta.changes) {
    // Only a committed, public reading may cause another GET. The run
    // cannot see blind evidence. Never fail a filing after its commit.
    try {
      if (await ctx.one("SELECT 1 FROM campaign_public WHERE note=? AND eligibility='eligible'", note)) {
        await revisitDue(ctx, task, evidence)
      }
    } catch {
      // Retry on a later engaged assignment.
    }
  }
  const result = await statusFor(ctx, task.task, payload, !changes.at(-2).meta.changes)
  check(result, 'Assignment stopped, expired or unavailable. No new publication.', 409)
  return data(result)
}

async function mine(ctx) {
  const { b, all, person, data, check } = ctx
  allowed(ctx, ['cursor'])
  const cursor = b.cursor ?? Date.now() + 1
  // Many findings can arrive in the same millisecond. Keep the old
  // timestamp boundary for clients with a saved cursor.
  const match = typeof cursor === 'string' && /^([1-9]\d{0,15}):([a-f0-9]{32})$/.exec(cursor)
  const before = match ? Number(match[1]) : cursor
  check(Number.isSafeInteger(before) && before > 0, 'Invalid cursor.')
  const notes = await all(
    `SELECT n.id,c.brief,c.vessel,c.year,k.id search,n.created,n.citation,n.state,n.private_json,
  x.confidence,x.claims,x.series,p.rule,p.points,k.expires,
  (SELECT paused FROM campaign_checks h WHERE h.item=n.id AND EXISTS(SELECT 1 FROM campaign_public v WHERE v.note=n.id)) paused,
  EXISTS(SELECT 1 FROM coast_publications v WHERE v.note=n.id) shared,
  EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=n.id) visible
  FROM runs k JOIN coast_tasks t ON t.run=k.id JOIN campaign_cases c ON c.question=t.question
  JOIN coast_notes n ON n.task=t.id LEFT JOIN campaign_receipts x ON x.note=n.id
  LEFT JOIN recognition_awards p ON p.item=n.id AND p.slot GLOB 'campaign:*'
  WHERE k.person=? AND (n.created,n.id)<(?,?) ORDER BY n.created DESC,n.id DESC LIMIT 51`,
    person.id,
    before,
    match ? match[2] : '',
  )
  const active = await all(
    `SELECT k.id,k.started,k.expires,k.allowance,p.share,s.subject,s.area,
  (SELECT count(*) FROM coast_tasks t WHERE t.run=k.id AND t.finished IS NOT NULL) completed
  FROM runs k JOIN preferences p ON p.run=k.id JOIN campaign_scopes s ON s.run=k.id
  WHERE k.person=? AND k.stopped=0 AND k.expires>? ORDER BY k.started DESC LIMIT 4`,
    person.id,
    Date.now(),
  )
  return data({
    sessions: active,
    notes: notes.slice(0, 50).map(({ private_json, claims, ...n }) => ({
      ...n,
      paused: n.visible ? n.paused : null,
      claims: claims && !(n.paused && n.visible) ? JSON.parse(claims) : undefined,
      details: logDetails(private_json),
      canPublish: ['matched', 'coverage'].includes(n.state),
    })),
    cursor: notes.length > 50 ? notes[49].created + ':' + notes[49].id : null,
  })
}
async function visibility(ctx) {
  const { b, check, data, person, one, run } = ctx
  allowed(ctx, ['id', 'share'])
  check(
    typeof b.id === 'string' && /^[a-f0-9]{32}$/.test(b.id) && typeof b.share === 'boolean',
    'Choose a citation and sharing preference.',
  )
  const owned = await one(
    `SELECT 1 FROM campaign_reports c JOIN coast_tasks t ON t.id=c.task
    JOIN runs r ON r.id=t.run WHERE c.note=? AND r.person=?`,
    b.id,
    person.id,
  )
  check(owned, 'No such receipt.', 404)
  if (b.share) await publish(ctx, b.id, person.id).run()
  else await run('DELETE FROM coast_publications WHERE note=?', b.id)
  const row = await one(
    `SELECT EXISTS(SELECT 1 FROM coast_publications WHERE note=?) shared,
  EXISTS(SELECT 1 FROM coast_visible WHERE id=?) visible`,
    b.id,
    b.id,
  )
  check(!b.share || row.shared, 'Only matched passages and bounded search outcomes can be shared.', 409)
  return data({ shared: !!row.shared, visible: !!row.visible })
}
async function queue(ctx) {
  const { query, data, check, all } = ctx
  const area = query.get('area'),
    take = Number(query.get('limit') || 12)
  check(
    [...query].every(([k]) => ['area', 'limit'].includes(k)) &&
      Number.isInteger(take) &&
      take > 0 &&
      take <= 24,
    'Choose a region and a limit from 1 to 24.',
  )
  const deck = await deckFor(ctx, { area }, null)
  const priority = deck.slice(0, take)
  if (!priority.length) return data({ area, questions: [], busy: true })
  const records = await ctx.env.DOCUMENT_INDEX.prepare(
    `SELECT o.key,s.name,s.year,s.craft,o.type,o.priority FROM opportunity o
  JOIN subject s ON s.id=o.subject WHERE o.key IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(priority.map((x) => x.key)))
    .all()
  const subjects = new Map(records.results.map((x) => [x.key, x]))
  const totals = await all(
    `SELECT c.brief,p.* FROM campaign_cases c JOIN campaign_progress p ON p.question=c.question
  WHERE p.citations+p.attempts>0 AND c.brief IN(SELECT value FROM json_each(?))`,
    JSON.stringify(priority.map((x) => x.key)),
  )
  const stats = new Map(totals.map((p) => [p.brief, p]))
  return data({
    area,
    questions: priority.map((row) => {
      const p = stats.get(row.key)
      return {
        ...subjects.get(row.key),
        path: link(row.key),
        purpose: direction({ focus: row.type }, p),
        revision: p?.revision || 0,
        citations: p?.citations || 0,
        checked: p?.checked || 0,
        attempts: p?.attempts || 0,
      }
    }),
    policy: conditions,
    checks: !!dailyLimit(ctx.env),
  })
}

// Progress, timestamps and revisions derive only from the public projection.
// Do not expose blind leases, stalled private searches or notebook edits.
async function recent({ query, data, check, all }) {
  check(![...query].length, 'Recent citations take no parameters.')
  const rows =
    await all(`SELECT c.brief,c.vessel,c.year,c.focus,p.citations,p.checked,p.disputed,p.backed,p.updated
  FROM campaign_progress p JOIN campaign_cases c ON p.question=c.question
  WHERE p.citations>0 ORDER BY p.updated DESC,p.question LIMIT 12`)
  return data({ records: rows.map(({ brief, ...x }) => ({ ...x, path: link(brief) })) })
}
