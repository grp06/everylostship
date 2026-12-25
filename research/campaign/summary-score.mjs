// Private replay reopens provider receipts on disk. Public checks take no
// secrets, network, local transcript, identifying text or metadata.
import { assignment, sha } from './summary-draw.mjs'
import { packet as inspected } from './lake-score.mjs'
import { readFileSync as read, existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { readInquiry } from '../../worker/campaign-inquiry.js'
import { registerTerm } from '../../worker/campaign-names.js'
import { normalize, visibleText } from '../../worker/evidence.js'
import { date } from '../../worker/claims.js'
const draw = 'research/campaign/summary-sample.json',
  dest = 'research/campaign/summary-results.json'
assert.equal(sha(read(draw)), '22605d189244e25547756e63860ba2b6bb398e9f51e4a5045b1c691229032f55')
const order = JSON.parse(read(draw)).transfer
const redactedEntries = new Set([
  'government file',
  'government page',
  'other publisher',
  'abstained',
  'interrupted',
])
const study = '9750229447aa336272dbcf16c933374c2210bb768938040b1b6184e8c4866f10'
const roles = ['public', 'independent']
const words = (value, text) => !!text && (' ' + value + ' ').includes(' ' + text + ' ')
const stages = {
  grounding: /\b(?:grounding|grounded|aground|stranding|stranded)\b/,
  sinking: /\b(?:sinking|sank|foundered|foundering)\b/,
  capsizing: /\b(?:capsize|capsizing|capsized)\b/,
  fire: /\bfire\b/,
  collision: /\b(?:collided|collision)\b/,
}
const fingerprint = /^[a-f0-9]{64}$/
const count = (list, test) => list.filter(test).length
function bounds(n, total) {
  if (!total) return null
  const z = 1.959963984540054,
    p = n / total,
    a = p + (z * z) / (2 * total),
    b = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))
  return [a - b, a + b].map((v) =>
    Number((Math.max(0, Math.min(1, v / (1 + (z * z) / total))) * 100).toFixed(2)),
  )
}
const jsonl = (f) =>
  read(f, 'utf8')
    .trim()
    .split('\n')
    .map((z) => JSON.parse(z))
const spell = (t) => normalize(t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'))
function reading(item, reader, docs, session, log) {
  const { base, chunks } = inspected(log, session, docs)
  const calls = {
    search: base.search,
    extract: base.extract,
    reuseSearch: base.reuseSearch,
    reuseExtract: base.reuseExtract,
  }
  if (!base.opened) return { ...calls, kind: session ? 'abstained' : 'interrupted', labels: [] }
  const p = session.body,
    u = new URL(p.url),
    texts = chunks.map(spell)
  assert.equal(session.response.status, 'received')
  const bodyRead = log
    .filter((x) => x.method === 'extract')
    .flatMap((x) => docs.get(x.id)?.results || [])
    .filter((x) => x.url === p.url && (!x.final_url || x.final_url === p.url))
    .flatMap((x) => [x.full_content, ...(x.excerpts || [])])
    .filter(Boolean)
    .map(spell)
  assert.ok(bodyRead.length)
  const agency = u.hostname.endsWith('.gov.uk') || u.hostname === 'gov.uk'
  const kind = agency
    ? u.hostname === 'www.gov.uk'
      ? 'government page'
      : 'government file'
    : 'other publisher'
  const name = registerTerm(item.vessel)
  const printedName = texts.some((x) => words(x, name))
  const samePage = p.url === item.original
  const labels = p.events.map((e) => {
    const q = spell(e.words)
    const exact = q.length >= 10 && texts.some((x) => words(x, q)) && bodyRead.some((x) => words(x, q))
    const subject = words(q, name),
      stageWord = !!stages[e.stage]?.test(q)
    const calendar = !!e.day && date(q) === e.day,
      day = !!e.day && e.day === reader?.day,
      stage = day && !!reader?.incident && e.stage === reader.incident
    const own = kind === 'government page' ? samePage : printedName
    const narrative = stage && exact && calendar && subject && stageWord && own
    const renderedAgain = Boolean(narrative && words(normalize(visibleText(reader.summary)), q))
    const region = Object.entries(reader?.fields || {}).find(([k]) => !/(?:year|date)$/.test(k))?.[1]
    return {
      exact,
      subject,
      stageWord,
      calendar,
      day,
      stage,
      narrative,
      renderedAgain,
      area: Boolean(narrative && region && e.area === region && words(q, normalize(region))),
    }
  })
  return { ...calls, kind, subjectSomewhere: printedName, pinned: samePage, file: sha(p.url), labels }
}
async function replay(folder) {
  const { card } = await import(pathToFileURL(join(resolve(folder), 'mask-card.mjs')))
  const { cases, packet } = assignment()
  assert.deepEqual(packet.transfer, order)
  assert.equal(sha(read('worker/campaign-inquiry.js')), study, 'use the frozen worker')
  const data = (p) => JSON.parse(read(join(folder, p)))
  const have = (p) => existsSync(join(folder, p))
  const materials = jsonl(join(folder, 'requests.jsonl')).filter((q) =>
    /^statement-(?:public|independent)-transfer-\d+$/.test(q.run),
  )
  const journal = jsonl(join(folder, 'statement-execution.jsonl'))
  const ids = new Set(materials.filter((y) => y.method === 'extract').map((z) => z.id)),
    pages = new Map()
  for (const f of readdirSync(folder).filter((x) => x.endsWith('.res'))) {
    const doc = data(f)
    if (ids.has(doc.extract_id)) pages.set(doc.extract_id, doc)
  }
  const group = new Map()
  return packet.transfer.map((k, i) => {
    const item = cases.get(k),
      name = registerTerm(item.vessel)
    if (!group.has(name)) group.set(name, group.size)
    const link = {
      url: item.original,
      title: item.title,
      edition: item.edition,
      basis: 'report_candidate',
      collection: 'maib',
    }
    const brief = { vessel: item.vessel, year: item.year, existing: [link], editions: [item.edition] }
    const api = 'reading-transfer-' + i + '.manuscript',
      html = 'print-transfer-' + i + '.render'
    const doc = data(api),
      page = read(join(folder, html), 'utf8')
    assert.ok(page.includes(new URL(item.original).pathname))
    const clean = visibleText(page).replace(/\s+/gu, ' ')
    const printed = clean.match(/Date of occurrence:\s*(\d{1,2} [A-Za-z]+ (?:19|20)\d\d)\b/)?.[1]
    const listed = doc.details.metadata.date_of_occurrence
    const duplicate = !!printed && !!listed && date(normalize(printed)) === listed
    const result = readInquiry(brief, link, doc)
    const stage = result?.incident || null,
      day = result?.day,
      accepted = !!result?.fields['occurrence.date']
    const zone = Object.entries(result?.fields || {}).find(([p]) => !/(?:year|date)$/.test(p))?.[1]
    const indexed = !!(
      result &&
      listed === item.hint &&
      duplicate &&
      day === listed &&
      words(normalize(clean), name)
    )
    const lead = normalize(result?.summary.split(/(?<=[.!?]) (?=[A-Z0-9])/u)[0] || '')
    const letter =
      accepted &&
      indexed &&
      words(normalize(clean), normalize(result.summary)) &&
      words(normalize(result.opening), name) &&
      words(normalize(result.summary), name)
    const caption = !!(
      stage &&
      letter &&
      words(normalize(clean), lead) &&
      date(lead) === day &&
      words(lead, name) &&
      stages[stage]?.test(lead)
    )
    const candidate = card('transfer', i),
      text = 'statement-mask-transfer-' + i + '.label'
    const fresh = have(text) ? data(text) : null
    if (fresh) {
      assert.equal(fresh.token, k)
      assert.equal(fresh.sha, sha(candidate.phrase))
    }
    const m = fresh?.reader
    const masked = !candidate
      ? 'unavailable'
      : !fresh
        ? 'error'
        : !m
          ? 'abstained'
          : m.strong
            ? 'dated'
            : 'tentative'
    const row = {
      token: k,
      group: group.get(name),
      api: sha(read(join(folder, api))),
      html: sha(page),
      printedIndex: duplicate,
      outcome: !result ? 'unmatched' : !accepted ? 'index' : stage ? 'stage' : 'occurrence',
      fieldReproduced: letter,
      stage,
      caption,
      area: !!zone,
      masked,
      maskedDay: !!(m?.strong && m.day === listed),
      maskedEvent: !!(stage && m?.strong && m.day === day && m.stage === stage),
      maskedArea: !!(zone && m?.area === zone && m?.stage === stage && m?.day === day && m.strong),
    }
    for (const route of roles) {
      const tag = 'statement-' + route + '-transfer-' + i
      const logs = materials.filter((x) => x.run === tag),
        j = journal.filter((x) => x.run === tag)
      assert.equal(j.length, 2)
      assert.ok(logs.every((x) => x.at >= j[0].at && x.at <= j[1].at))
      assert.equal(j[0]?.state, 'started')
      assert.ok(j.every((v) => v.token === k))
      assert.ok(j.at(-1).state !== 'started')
      assert.ok(logs.some((x) => x.method === 'search' && x.mode === 'advanced' && x.status === 200))
      assert.ok(logs.every((x) => x.cache || x.status === 200))
      const receipt = have(tag + '.receipt') ? data(tag + '.receipt') : null
      if (receipt) assert.equal(receipt.response.status, j.at(-1).state)
      else assert.equal(j.at(-1).state, 'error')
      row[route] = reading(item, result, pages, receipt, logs)
    }
    return row
  })
}

function metrics(rows) {
  const result = { cases: rows.length, subjects: new Set(rows.map((r) => r.group)).size }
  const typed = rows.filter((r) => ['stage', 'occurrence'].includes(r.outcome))
  const events = typed.filter((r) => r.stage)
  const totals = (list, f) => ({
    n: count(list, f),
    total: list.length,
    Wilson95: bounds(count(list, f), list.length),
  })
  for (const [label, list] of Object.entries({
    unmatched: rows.filter((r) => r.outcome === 'unmatched'),
    index: rows.filter((r) => r.outcome === 'index'),
    dated: typed,
    stages: events,
    area: events.filter((r) => r.area),
  }))
    result[label] = list.length
  result.printedIndex = count(rows, (r) => r.printedIndex)
  result.datedCoverage = totals(rows, (r) => r.fieldReproduced)
  result.printMatch = totals(typed, (r) => r.fieldReproduced)
  result.eventCoverage = totals(rows, (r) => r.stage)
  result.rendered = totals(events, (r) => r.caption)
  result.masked = Object.fromEntries(
    ['dated', 'unavailable', 'error', 'abstained', 'tentative'].map((x) => [
      x,
      count(rows, (r) => r.masked === x),
    ]),
  )
  result.maskedPrinted = count(rows, (r) => r.maskedDay)
  result.maskedVisible = count(typed, (r) => r.maskedDay)
  result.maskedEvent = totals(events, (r) => r.maskedEvent)
  for (const arm of roles) {
    const group = rows.map((r) => r[arm]),
      raw = group.flatMap((x) => x.labels)
    const c = (pred) => count(raw, pred)
    result[arm] = {
      sessions: rows.length,
      searches: group.reduce((s, r) => s + r.search, 0),
      liveSearch: group.reduce((s, r) => s + r.search - r.reuseSearch, 0),
      extracts: group.reduce((s, r) => s + r.extract, 0),
      liveExtract: group.reduce((s, r) => s + r.extract - r.reuseExtract, 0),
      opened: count(group, (r) => r.labels.length),
      documents: new Set(group.filter((x) => x.file).map((x) => x.file)).size,
      states: Object.fromEntries([...redactedEntries].map((t) => [t, count(group, (r) => r.kind === t)])),
      labels: raw.length,
      exact: c((e) => e.exact),
      subject: c((e) => e.subject),
      calendar: c((e) => e.calendar),
      quotedNameAndDay: c((e) => e.exact && e.subject && e.calendar),
      subjectWordsAndEvent: c((e) => e.exact && e.subject && e.calendar && e.stageWord),
      dayAgrees: count(typed, (r) => r[arm].labels.some((e) => e.day)),
      stageDay: count(events, (r) => r[arm].labels.some((e) => e.stage)),
      supported: totals(events, (r) => r[arm].labels.some((e) => e.narrative)),
      withArea: count(events, (r) => r[arm].labels.some((e) => e.area)),
    }
  }
  const complete = (r) =>
    r.caption &&
    r.maskedEvent &&
    r.public.labels.some((e) => e.renderedAgain && r.public.kind.startsWith('government'))
  result.agree = totals(rows, complete)
  result.followUpExamples = count(
    rows,
    (r) =>
      r.outcome === 'occurrence' &&
      r.maskedDay &&
      r.public.labels.some((e) => e.exact && e.subject && e.calendar && e.stageWord && e.day),
  )
  result.agreeWhenEmitted = totals(events, complete)
  result.alsoSecondPublisher = totals(
    events,
    (r) =>
      complete(r) &&
      r.independent.kind === 'other publisher' &&
      r.independent.labels.some((e) => e.narrative),
  )
  return result
}
function audit(report) {
  assert.equal(report.frozen, study)
  assert.deepEqual(
    report.rows.map((x) => x.token),
    order,
  )
  const columns =
    'token group api html printedIndex outcome fieldReproduced stage caption area masked maskedDay maskedEvent maskedArea public independent'.split(
      ' ',
    )
  const groups = new Set()
  for (const row of report.rows) {
    assert.deepEqual(Object.keys(row), columns)
    assert.ok(Number.isInteger(row.group) && row.group >= 0 && row.group <= groups.size)
    groups.add(row.group)
    for (const attr of ['api', 'html', 'token']) assert.match(row[attr], fingerprint)
    assert.ok(['unmatched', 'index', 'stage', 'occurrence'].includes(row.outcome))
    assert.ok(['dated', 'unavailable', 'error', 'abstained', 'tentative'].includes(row.masked))
    assert.equal(row.outcome === 'stage', !!row.stage)
    if (row.stage) assert.ok(Object.hasOwn(stages, row.stage))
    for (const k of [
      'printedIndex',
      'fieldReproduced',
      'caption',
      'area',
      'maskedDay',
      'maskedEvent',
      'maskedArea',
    ])
      assert.equal(typeof row[k], 'boolean')
    if (!row.stage) assert.ok(!row.caption && !row.area && !row.maskedEvent && !row.maskedArea)
    if (row.maskedEvent) assert.ok(row.maskedDay)
    if (row.maskedArea) assert.ok(row.maskedEvent && row.area)
    if (row.fieldReproduced) assert.ok(['stage', 'occurrence'].includes(row.outcome) && row.printedIndex)
    if (row.caption) assert.ok(row.fieldReproduced)
    if (row.maskedDay) assert.equal(row.masked, 'dated')
    assert.equal(row.api === row.html, false)
    for (const arm of roles) {
      const c = row[arm]
      assert.ok(redactedEntries.has(c.kind))
      assert.equal(!!c.file, !!c.labels.length)
      const keys = ['search', 'extract', 'reuseSearch', 'reuseExtract']
      for (const f of keys) assert.ok(Number.isInteger(c[f]) && c[f] >= 0 && c[f] <= 2)
      assert.ok(c.reuseSearch <= c.search && c.reuseExtract <= c.extract)
      if (c.file) {
        assert.match(c.file, fingerprint)
        assert.ok(c.search > 0 && c.extract > 0)
        assert.ok(c.labels.length <= 4)
        assert.equal(typeof c.pinned, 'boolean')
        assert.equal(typeof c.subjectSomewhere, 'boolean')
        keys.push('subjectSomewhere', 'pinned', 'file')
      }
      assert.deepEqual(Object.keys(c), [...keys.slice(0, 4), 'kind', ...keys.slice(4), 'labels'])
      for (const label of c.labels) {
        const wanted = [
          'exact',
          'subject',
          'stageWord',
          'calendar',
          'day',
          'stage',
          'narrative',
          'renderedAgain',
          'area',
        ]
        assert.deepEqual(Object.keys(label), wanted)
        for (const field of wanted) assert.equal(typeof label[field], 'boolean')
        if (label.stage) assert.ok(label.day && row.stage)
        assert.equal(
          label.narrative,
          label.stage &&
            label.exact &&
            label.subject &&
            label.stageWord &&
            label.calendar &&
            (c.kind === 'government page' ? c.pinned : c.subjectSomewhere),
        )
        if (label.renderedAgain) assert.ok(label.narrative)
        if (label.area) assert.ok(label.narrative && row.area)
      }
    }
  }
  assert.equal(report.rows.length, 85)
  assert.equal(groups.size, 78)
  assert.deepEqual(report.measurements, metrics(report.rows))
}
if (import.meta.main) {
  const [flag, folder, save] = process.argv.slice(2)
  if (flag) {
    assert.equal(flag, '--replay')
    const rows = await replay(folder)
    const report = { frozen: study, measurements: metrics(rows), rows }
    audit(report)
    const bytes = JSON.stringify(report, null, 2) + '\n'
    if (save === '--save') writeFileSync(dest, bytes, { flag: 'wx' })
    else if (save !== '--inspect') assert.equal(sha(bytes), sha(read(dest)))
    console.log(JSON.stringify(report.measurements))
  } else {
    const report = JSON.parse(read(dest))
    assert.equal(report.frozen, study)
    audit(report)
    console.log(JSON.stringify(report.measurements))
  }
}
