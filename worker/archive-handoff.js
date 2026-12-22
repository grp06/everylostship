// Public instructions come from this list, never from a reader's private reasoning.
const checks = {
  identity: 'Which original entry links this name to the hull? Compare builder, year and tonnage.',
  dates: 'Which date records the incident? Separate it from departure, publication, rescue and register years.',
  namesake: 'Could this be a different hull? Compare official numbers, build dates and name changes.',
  outcome: 'What happened to this hull afterwards? Look for a dated arrival, refloating, disposal or later loss.',
  independent: 'Which separately created record supports or contradicts this account? Trace copies to their original.',
}

export const archiveQuestions = {
  collision: ['identity', 'Which other vessel was involved? Compare both names in a collision inquiry.'],
  sequence: ['dates', 'Did the grounding and sinking happen on different days? Check a log or inquiry for both dates.'],
  survival: ['outcome', 'Did the other vessel survive the collision? Check a port arrival or later service record.'],
  salvage: ['outcome', 'Was the hull refloated or reused? Check a salvage record and its later service history.'],
  rescue: ['independent', 'Did the other vessel stop and assist? Check inquiry testimony for specific rescue actions.'],
  cause: ['independent', 'What did the inquiry establish about the cause? Separate findings from speculation.'],
  rename: ['namesake', 'Is there a documented change of name? Match official numbers across register editions.'],
}

export const archiveInstructions =
  'Check all relevant results already returned before another lookup. Test conflicting dates, identities and outcomes against the original entries. On an archive filing, optionally include handoff "stop" if the brief is covered or no specific check is left, or "check" with one material gap. Use a matching checkFor code for a precise question. When an assigned question is covered without a new citation, file kind "attempt", outcome "covered", the same gap and handoff "stop". Only owner sharing changes routing.'

// Work only from the visible, same-topic group. Withdrawing a reply reopens the
// earlier question. An independent observation keeps its own branch.
export function archiveRoutes(group) {
  const visible = new Map(group.map((s) => [s.note, s]))
  const answered = new Set(group.map((s) => s.parent))
  const routes = new Map()
  for (const s of group) {
    let route = 'check'
    if (s.handoff === 'stop' || s.paused || s.settled) route = 'stop'
    else if (answered.has(s.note)) route = 'reviewed'
    else {
      const seen = new Set([s.note])
      for (let p = visible.get(s.parent); p && !seen.has(p.note); p = visible.get(p.parent)) {
        if ((p.checkFor || p.gap) === (s.checkFor || s.gap)) {
          route = 'repeat'
          break
        }
        seen.add(p.note)
      }
    }
    routes.set(s.note, route)
  }
  return routes
}

export function archiveQuestion(source) {
  if (source.gap === 'dates' && source.dates?.length) {
    const list = source.dates.map((d) => d.predicate + ' on ' + d.value).join(', ')
    const disagreement = source.dates.some((d) => d.alternatives > 1)
    const question = disagreement
      ? 'Compare the conflicting dates for the same event. Check for time zones, later sightings and publication dates.'
      : 'Check for a different stage of the incident or contrary evidence in a separately created account.'
    return (
      'Reported so far for ' +
      source.name +
      ' · ' +
      list +
      '. ' +
      question +
      ' If already covered, pause this check instead of repeating a citation.'
    )
  }
  return archiveQuestions[source.checkFor]?.[1] || checks[source.gap]
}

export function archiveCheck(source, group) {
  const inspect = [source, ...group.sources.filter((s) => s.note !== source.note)].map((s) => s.note)
  return {
    question: archiveQuestion(source),
    inspect,
    stop: 'Read the listed citations first. Seek a new record only if this question remains open. If the evidence runs out, record the limitation. Repeating a question pauses this branch.',
  }
}

// A compact pass over archive references keeps ancestor checks and pauses
// correct even when the corresponding passages fall outside the recent window.
export async function archiveState({ all }, question) {
  const groups = new Map()
  let cursor=0
  for (;;) {
    const rows=await all(`SELECT d.note,d.topic,d.seq,d.name,n.gap,
       json_extract(n.private_json,'$.handoff') handoff,json_extract(n.private_json,'$.checkFor') checkFor,
       l.subject parent,
       (n.gap='dates' AND json_extract(n.private_json,'$.checkFor') IS NULL
        AND EXISTS (SELECT 1 FROM peer_state s WHERE s.subject=d.note AND s.status='well_supported')
        AND NOT EXISTS(SELECT 1 FROM peer_state s WHERE s.subject=d.note AND s.status NOT IN ('well_supported','superseded'))
        AND NOT EXISTS(SELECT 1 FROM research_public i WHERE i.subject=d.note AND i.basis='reader_reported'
          AND NOT EXISTS (SELECT 1 FROM peer_state p WHERE p.item=i.id))) settled,
       CASE WHEN n.gap='dates' THEN (SELECT json_group_array(json_object(
        'predicate',predicate,'value',object,'alternatives',alternatives)) FROM (
          SELECT predicate,object,count(*) OVER(PARTITION BY predicate) alternatives
          FROM research_public i WHERE i.question=d.question AND i.subject=d.note AND i.kind='claim'
           AND i.basis='reader_reported' AND NOT EXISTS(SELECT 1 FROM peer_state p WHERE p.item=i.id AND p.replacement IS NOT NULL)
           AND NOT EXISTS(SELECT 1 FROM recognition_current r
            WHERE r.item=i.id AND r.verdict IN ('supersede','decline')) GROUP BY predicate,object
           ORDER BY alternatives DESC, object,predicate LIMIT 6
       )) END dates,
       EXISTS(SELECT 1 FROM reading_leases reply JOIN coast_notes answer ON answer.task=reply.task
         JOIN coast_publications pub ON pub.note=answer.id
         WHERE reply.subject=d.note AND answer.state='coverage' AND answer.kind='attempt'
         AND json_extract(answer.private_json,'$.handoff')='stop') paused
       FROM reading_sources d JOIN coast_notes n ON n.id=d.note
       LEFT JOIN reading_leases l ON l.task=n.task AND l.expires>n.created
       WHERE d.question=? AND d.signal='archive' AND d.seq>? ORDER BY d.seq LIMIT 500`,question,cursor)
    for (const r of rows) {
      if (r.dates) r.dates=JSON.parse(r.dates)
      if(!groups.has(r.topic)) groups.set(r.topic,[])
      groups.get(r.topic).push(r)
    }
    if(rows.length<500)break
    cursor=rows.at(-1).seq
  }
  const state=new Map()
  for(const group of groups.values()){
    const routes=archiveRoutes(group)
    for(const row of group)state.set(row.note,{...row,routing:routes.get(row.note)})
  }
  return state
}
