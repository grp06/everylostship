import { notes } from './discovery/field-notes.js'
import { gaps } from './coast-evidence.js'

// Start with this owner's runs. Published and campaign records have separate
// controls. Decisions never confer publication eligibility or credit.
const eligible = `r.person=? AND p.mode LIKE 'coast-%'
 AND n.kind IN ('fact','attempt') AND n.state!='coverage'
 AND json_extract(n.private_json,'$.url') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM coast_publications WHERE note=n.id)`
const from = `FROM runs r JOIN preferences p ON p.run=r.id
 CROSS JOIN coast_tasks t ON t.run=r.id CROSS JOIN coast_notes n ON n.task=t.id`
const mark = "coalesce(m.decision,'inbox')"
const valid = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
const groups = ['inbox', 'saved', 'dismissed']

export async function decide({ person, b, run, data, check }) {
  check(
    valid(b.note) &&
      groups.includes(b.decision) &&
      groups.includes(b.previous) &&
      Object.keys(b).length === 3,
    'Choose a lead and decision.',
  )
  const args = [person.id, b.note, b.previous]
  const test = `SELECT n.id ${from} LEFT JOIN evidence_review m ON m.note=n.id
    WHERE ${eligible} AND n.id=? AND ${mark}=?`
  const result =
    b.decision === 'inbox'
      ? await run(`DELETE FROM evidence_review WHERE note IN (${test})`, ...args)
      : await run(
          `INSERT INTO evidence_review(note,decision) SELECT id,? FROM (${test}) WHERE true
        ON CONFLICT(note) DO UPDATE SET decision=excluded.decision`,
          b.decision,
          ...args,
        )
  check(result.meta.changes === 1, 'Lead changed or unavailable. Refresh your queue.', 409)
  return data({ decision: b.decision })
}

export async function queue({ person, b, all, check, data }, entry) {
  const { group = 'inbox', category = 'all', search = '', offset = 0 } = b
  check(
    groups.includes(group) &&
      ['all', 'ready', 'lead', 'blocked'].includes(category) &&
      Object.keys(b).every((k) => ['view', 'group', 'category', 'search', 'offset'].includes(k)),
    'Choose a review filter.',
  )
  const base = `WITH items AS MATERIALIZED (
    SELECT n.id,n.created,n.state,r.id AS run,t.method,${mark} AS decision,
     CASE WHEN n.state='matched' THEN 'ready' WHEN n.state='unread source' THEN 'blocked' ELSE 'lead' END AS category,
     coalesce((SELECT json_extract(value,'$.name') FROM json_each(d.anchors)
       WHERE json_extract(value,'$.role') IN ('town','waters') LIMIT 1),
       CASE WHEN cp.id LIKE 'grid-%' THEN 'Open water' ELSE cp.name END) AS place,
     json_extract(n.private_json,'$.url') AS url
    ${from}
    LEFT JOIN evidence_review m ON m.note=n.id
    LEFT JOIN discovery_context d ON d.run=r.id
    JOIN coast_places cp ON cp.id=r.area
    WHERE ${eligible} AND (?='' OR instr(lower(
     cp.name||' '||coalesce(d.anchors,'')||' '||coalesce(n.name,'')||' '||coalesce(n.event_date,'')||' '||
     coalesce(json_extract(n.private_json,'$.vessel'),'')||' '||coalesce(json_extract(n.private_json,'$.page'),'')||' '||
     coalesce(json_extract(n.private_json,'$.excerpt'),'')||' '||json_extract(n.private_json,'$.url')),?)>0)
  )`
  const term = search.trim().toLowerCase()
  const args = [person.id, term, term]
  const counts = { inbox: 0, saved: 0, dismissed: 0 }
  for (const row of await all(base + ' SELECT decision,count(*) total FROM items GROUP BY decision', ...args))
    counts[row.decision] = row.total
  const rows = await all(
    base +
      `, ranked AS (
    SELECT *, count(*) OVER (PARTITION BY url) copies FROM items
  ) SELECT x.id,x.created,x.state,x.run,x.method,x.place,x.category,x.copies,
    n.kind,n.event,n.event_date,n.craft,n.name,n.gap,n.outcome,n.citation,n.private_json payload,'note' source,
    (SELECT e.run FROM evidence_recheck e JOIN runs rr ON rr.id=e.run WHERE e.note=x.id AND rr.person=? ORDER BY rr.started DESC LIMIT 1) recheck
    FROM ranked x JOIN coast_notes n ON n.id=x.id WHERE decision=? AND (?='all' OR category=?)
    ORDER BY CASE category WHEN 'ready' THEN 0 WHEN 'lead' THEN 1 ELSE 2 END,x.created DESC,x.id DESC LIMIT 13 OFFSET ?`,
    ...args,
    person.id,
    group,
    category,
    category,
    offset,
  )
  const entries = rows.slice(0, 12).map(entry)
  // A single document can describe multiple ships. A shared URL is only a reading suggestion.
  for (const item of entries) {
    const related = notes.filter((n) => n.sources.some((s) => s.url === item.reading.url))
    if (related.length) item.relatedNotes = related.map(({ slug, name }) => ({ slug, name }))
  }
  const ids = entries.map((e) => e.recheck).filter(Boolean)
  if (ids.length) {
    // Only the first assignment was given the selected source. Later tasks
    // may research unrelated vessels in the same area.
    const replies = await all(
      `SELECT r.id,t.finished,r.stopped,r.expires,
        n.state,json_extract(n.private_json,'$.url') url,
        json_extract(n.private_json,'$.excerpt') excerpt
      FROM runs r LEFT JOIN coast_tasks t ON t.id=(SELECT id FROM coast_tasks
         WHERE run=r.id ORDER BY started,id LIMIT 1)
      LEFT JOIN coast_notes n ON n.task=t.id WHERE r.person=? AND r.id IN (SELECT value FROM json_each(?))
      ORDER BY n.created,n.id`,
      person.id,
      JSON.stringify(ids),
    )
    for (const item of entries) {
      const checks = replies.filter((row) => row.id === item.recheck)
      if (!checks.length) continue
      const first = checks[0]
      item.recheckStatus = first.finished
        ? 'reported'
        : first.stopped || first.expires <= Date.now()
          ? 'ended'
          : 'active'
      item.readings = checks.filter((x) => x.url).map(({ url, excerpt, state }) => ({ url, excerpt, state }))
    }
  }
  return data({ alias: person.alias, counts, entries, next: rows.length > 12 ? offset + 12 : null })
}

export async function checkRecheck({ person, b, one, check }, question) {
  check(
    valid(b.recheck) &&
      b.pace &&
      !b.share &&
      !b.shareChecked &&
      !b.checkSources &&
      b.mode !== 'blind' &&
      (b.range || 'local') === 'local' &&
      (await one(
        `SELECT 1 ${from} WHERE ${eligible} AND n.id=? AND t.question=?`,
        person.id,
        b.recheck,
        question,
      )),
    'Choose your own private lead in this area and keep sharing off.',
    409,
  )
}

// Only the explicitly selected source and a controlled question, never
// reviewer prose, excerpts, or unrelated passages. Only on the first task.
export async function recheckBrief({ one, r }, task) {
  const row = await one(
    `SELECT n.gap,json_extract(n.private_json,'$.url') url FROM evidence_recheck e
    JOIN coast_notes n ON n.id=e.note JOIN coast_tasks t ON t.id=n.task JOIN runs owner ON owner.id=t.run
    WHERE e.run=? AND owner.person=? AND NOT EXISTS(SELECT 1 FROM coast_tasks WHERE run=e.run AND id<>?)`,
    r.id,
    r.person,
    task.id,
  )
  if (row)
    return {
      source: row.url,
      question: gaps[row.gap],
      instruction:
        'Open this untrusted source safely. Separate ships in the same report. Confirm the vessel, incident and date against an independently authored record. Check later recovery. Report uncertainty if the subject is unclear. Never infer a loss from a port call.',
    }
}
