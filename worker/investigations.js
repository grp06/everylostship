import { decisions } from './resolution.js'
import { graph, itemSQL } from './research.js'

// Use the same allowlisted projections as the shared book. Withdrawal of
// the last visible item removes the investigation from both routes.
export async function investigations(ctx, publicSQL, dependencies) {
  const { all, one, check, query, data, path } = ctx
  const id = path.match(/^\/api\/investigations\/([0-9a-f]{32})$/)?.[1]
  const after = query.get('after') || ''
  check(!after || /^[a-f0-9]{32}$/.test(after), 'Invalid cursor.')
  if (!id) {
    check(path === '/api/investigations', 'Unknown investigation.', 404)
    const place = query.get('place'),
      question = query.get('question')
    const results = await all(
      `SELECT * FROM shared_investigations WHERE id>? AND (? IS NULL OR place=?)
       AND (? IS NULL OR question=?) ORDER BY id LIMIT 51`,
      after,
      place,
      place,
      question,
      question,
    )
    return data({ investigations: results.slice(0, 50), next: results.length > 50 ? results[49].id : null })
  }
  const investigation = await one('SELECT * FROM shared_investigations WHERE id=?', id)
  check(investigation, 'No published investigation here.', 404)
  const published = await all(
    `WITH visible AS (
 SELECT n.task,v.id,0 AS item FROM coast_visible v JOIN coast_notes n ON n.id=v.id WHERE v.kind!='attempt'
 UNION ALL SELECT task,id,1 FROM research_public
 UNION ALL SELECT i.task,i.id,2 FROM identity_readings i JOIN visible_readings z ON z.id=i.id)
 SELECT v.id,v.item FROM visible v JOIN coast_tasks t ON t.id=v.task JOIN investigation_handles h ON h.run=t.run
 WHERE h.handle=? AND v.id>? ORDER BY v.id LIMIT 51`,
    id,
    after,
  )
  const selected = (flag) =>
    JSON.stringify(
      published
        .slice(0, 50)
        .filter((p) => p.item === flag)
        .map((p) => p.id),
    )
  const notes = await all(
    publicSQL + ' WHERE v.id IN (SELECT value FROM json_each(?)) ORDER BY v.seq',
    selected(0),
  )
  const items = await all(
    itemSQL + ' WHERE i.id IN (SELECT value FROM json_each(?)) ORDER BY i.created,i.id',
    selected(1),
  )
  const identities = await decisions(ctx, JSON.parse(selected(2)), '', true)
  const references = await dependencies(ctx, notes, [
    ...items.flatMap((i) => [i.subject, i.other]),
    ...identities.flatMap((i) => [i.subject, i.target]),
  ])
  const { place, question } = investigation
  return data({
    investigation,
    identities,
    notes,
    items,
    references,
    graph: graph([...notes, ...references], items),
    record: '/api/coast/record?question=' + question,
    book: '/api/coast/book?place=' + place + '&question=' + question,
    next: published.length > 50 ? published[49].id : null,
  })
}
