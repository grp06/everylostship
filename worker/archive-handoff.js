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
    if (s.handoff === 'stop' || s.paused) route = 'stop'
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
  return archiveQuestions[source.checkFor]?.[1] || checks[source.gap]
}

export function archiveCheck(source, group) {
  const inspect = [source, ...group.sources.filter((s) => s !== source)].map((s) => s.note)
  return {
    question: archiveQuestion(source),
    inspect,
    stop: 'Read the listed citations first. Seek a new record only if this question remains open. If the evidence runs out, record the limitation. Repeating a question pauses this branch.',
  }
}
