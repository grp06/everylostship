import { evidenceStatus } from './peer.js'
import { readingLinks } from './source-links.js'
import { archiveQuestion, archiveState } from './archive-handoff.js'
import { datedEvents, dateDifferences, workQueue } from './research.js'

// An area question is a durable address. The subject of a statement is a specific
// observation, never a name or an inferred hull. Read only live public endpoints.
// Collapse identical statements for the overview, but retain every citation below.
const ledger = `WITH facts AS MATERIALIZED (
 SELECT v.id,v.kind,v.person,v.name,v.craft,v.event,v.event_date,v.state,v.gap,v.citation,
 v.relation,v.lhs,v.rhs,v.tests,n.created,d.signal,m.anchor,
 CASE WHEN d.signal='archive' THEN json_extract(n.private_json,'$.locator') END locator,
 CASE WHEN d.signal='archive' THEN json_extract(n.private_json,'$.locality') END locality,
 CASE WHEN d.signal='archive' AND d.topic=parent.topic THEN l.subject END parent
 FROM coast_visible v JOIN coast_notes n ON n.id=v.id
 LEFT JOIN discovery_mentions m ON m.note=v.id
 LEFT JOIN coast_readings d ON d.note=v.id
 LEFT JOIN reading_leases l ON l.task=n.task AND l.expires>n.created
 LEFT JOIN reading_sources parent ON parent.note=l.subject AND parent.question=v.question
 WHERE v.question=?1 AND v.kind!='attempt'
), publicItems AS MATERIALIZED (
 SELECT id,kind,created,person,subject,other,object,predicate,citation,qualification,basis,target
 FROM research_public WHERE question=?1
), proposals AS (
 SELECT i.id,i.person,i.created,i.subject,i.other FROM facts f JOIN identity_readings i ON i.subject=f.id
 UNION ALL
 SELECT i.id,i.person,i.created,i.other,i.subject FROM facts f JOIN identity_readings i ON i.other=f.id
 WHERE NOT EXISTS(SELECT 1 FROM facts origin WHERE origin.id=i.subject)
), entries AS MATERIALIZED (
 SELECT f.id,f.created,f.person,f.kind,coalesce(f.lhs,f.id) subject,f.rhs other,
 coalesce(f.parent,(SELECT l.id FROM facts l WHERE l.id=f.tests)) target,
 coalesce(f.relation,f.event) predicate,f.event_date value,f.citation,
 CASE WHEN signal='archive' THEN 'archive lead' WHEN signal='document' THEN 'document lead'
      WHEN event='mention' THEN 'mention' ELSE state END basis,
 f.locality caution,f.locator,f.gap,f.anchor FROM facts f
 UNION ALL
 SELECT i.id,i.created,i.person,i.kind,i.subject,i.other,
 (SELECT p.id FROM research_public p WHERE p.id=i.target),i.predicate,i.object,i.citation,
 i.basis,i.qualification,NULL,NULL,NULL FROM publicItems i
 UNION ALL
 SELECT i.id,i.created,i.person,'identity',i.subject,coalesce(i.other,v.ship),NULL,
 v.dimension,v.verdict,NULL,CASE WHEN EXISTS (SELECT 1 FROM visible_readings alt
 WHERE alt.pair=v.pair AND alt.dimension=v.dimension AND alt.verdict<>v.verdict)
 THEN 'contested' ELSE 'hypothesis' END,NULL,NULL,NULL,NULL
 FROM proposals i JOIN visible_readings v ON v.id=i.id
), scoped AS MATERIALIZED (
 SELECT * FROM entries WHERE ?2='' OR (?2 IN (subject,other,target) AND EXISTS (SELECT 1 FROM facts WHERE id=?2 AND kind='fact'))
), positions AS (
 SELECT subject,predicate,lower(value) value,
 coalesce(min(CASE WHEN EXISTS(SELECT 1 FROM peer_state ps WHERE ps.item=scoped.id AND ps.corrects IS NOT NULL) THEN id END),
 min(CASE WHEN EXISTS(SELECT 1 FROM recognition_current d JOIN publicItems old ON old.id=d.item
  WHERE d.replacement=scoped.id) THEN id END),
  min(CASE WHEN EXISTS(SELECT 1 FROM peer_state ps WHERE ps.item=scoped.id AND ps.counted=1) THEN id END),
  min(CASE WHEN target IS NOT NULL AND caution IN ('later_observation','different_stage','time_zone','publication_date') THEN id END),
   min(CASE WHEN target IS NOT NULL THEN id END),min(id)) sample,count(*) reports,
 count(distinct citation) citations,max(created) latest,
 max(scoped.target IS NOT NULL AND EXISTS(SELECT 1 FROM publicItems prior WHERE prior.id=scoped.target AND prior.kind='claim'
   AND lower(prior.object)<>lower(scoped.value))) challenged
 FROM scoped WHERE NOT EXISTS(SELECT 1 FROM peer_state p WHERE p.item=scoped.id AND p.replacement IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM recognition_current d
 WHERE d.item=scoped.id AND d.verdict IN ('supersede','decline')) AND ((kind='claim' AND basis!='reference_only')
    OR (kind='fact' AND predicate!='mention' AND length(value)=10)) GROUP BY subject,predicate,lower(value)
)`
// SQLite 3.54 expands nested views for every reference, even in materialized
// CTEs. Compute each section separately within one atomic D1 read batch.
// One row per issue carries its statement count and whether it is disputed.
const countsSQL = `${ledger}, issues AS (
 SELECT count(*) statements,
 (min(value GLOB '????-??-??') OR max(challenged)) AND count(*)>1 disputed
 FROM positions GROUP BY subject,predicate
)
 SELECT count(*) contributions,count(DISTINCT person) contributors,count(DISTINCT citation) citations,
 count(*) FILTER (WHERE basis='contested' OR predicate IN ('contradicts','challenge')) challenges,
 max(totals.disputes) disputes,max(totals.statements) statements FROM scoped CROSS JOIN
 (SELECT count(*) FILTER (WHERE disputed) disputes,coalesce(sum(statements),0) statements FROM issues) totals`

const historySQL = `SELECT 'history' section,id,NULL reports,NULL alternatives,NULL sources
 FROM (SELECT id FROM scoped WHERE (created,id)<(?3,?4) ORDER BY created DESC,id DESC LIMIT 26)`
const concernsSQL = `SELECT 'challenge' section,id,NULL reports,NULL alternatives,NULL sources FROM (
 SELECT id FROM scoped WHERE basis='contested' OR predicate IN ('contradicts','challenge')
 ORDER BY created DESC,id LIMIT 6)`
const claimsSQL = `SELECT 'claim' section,sample id,reports,alternatives,citations sources FROM (
 SELECT positions.*, CASE WHEN min(value GLOB '????-??-??') OVER issue OR max(challenged) OVER issue
 THEN count(*) OVER issue ELSE 1 END alternatives
 FROM positions WINDOW issue AS (PARTITION BY subject,predicate)
 ORDER BY alternatives>1 DESC,latest DESC,sample LIMIT 12)`
const sectionSQL = (selection) => `${ledger}, selected AS (${selection})
 SELECT x.section,x.reports,x.alternatives,x.sources,e.id,e.created,e.kind,e.subject,e.predicate,
 e.other,e.target,e.value,e.citation,e.basis,e.caution,e.locator,e.gap,e.anchor,
 h.handle contributorHandle,peer.status confidence,peer.support,peer.matched,peer.counted,peer.countReason,
 decision.verdict AS reviewDecision,decision.reason AS reviewReason,
 coalesce(replacement.id,peer.replacement) AS replacedBy,coalesce(former.id,peer.corrects) AS corrects,
 coalesce(a.name,a.craft) vessel,coalesce(p.github,p.alias) byline,
 CASE WHEN e.person<>original.id THEN coalesce(original.github,original.alias) END predecessor,
 CASE WHEN peer.corrects IS NOT NULL THEN 'supported_correction'
 WHEN peer.replacement IS NOT NULL THEN 'superseded'
 WHEN former.id IS NOT NULL THEN 'reviewed_correction'
 WHEN decision.verdict='supersede' THEN 'superseded'
 WHEN e.kind='claim' AND prior.kind='claim' THEN
   CASE WHEN lower(e.value)=lower(prior.object) THEN 'supports' ELSE 'alternative' END END stance,
 (SELECT request FROM research_results WHERE answer=e.id LIMIT 1) answers,
 prior.citation compared,prior.object comparedValue, paired.question otherQuestion,paired.name otherVessel,paired.citation otherCitation,
 (SELECT reasons FROM visible_readings v WHERE v.id=e.id AND e.kind='identity') signals,
 a.citation original,a.locator reference
 FROM selected x JOIN scoped e ON x.id=e.id JOIN people p ON p.id=e.person
 JOIN facts a ON a.id=e.subject LEFT JOIN publicItems prior ON prior.id=e.target
 LEFT JOIN coast_visible paired ON paired.id=e.other
 LEFT JOIN facts parent ON parent.id=e.target
 JOIN people original ON original.id=coalesce(prior.person,parent.person,a.person)
 LEFT JOIN peer_public peer ON peer.item=e.id
 LEFT JOIN contributor_handles h ON h.person=e.person
 LEFT JOIN recognition_current decision ON decision.item=e.id
 LEFT JOIN publicItems replacement ON replacement.id=decision.replacement
 LEFT JOIN recognition_current fix ON fix.replacement=e.id
 LEFT JOIN publicItems former ON former.id=fix.item
 ORDER BY e.created DESC,e.id DESC`

// A matching name is a lead, including a reported former name on either side.
// Explicit assessments remain in the ledger even beyond this suggestion limit.
const connections = `WITH terms AS MATERIALIZED (
 SELECT v.id,v.name term,v.name vessel,v.question,0 alias FROM coast_visible v
 WHERE v.question=?1 AND v.kind='fact' AND v.name IS NOT NULL
 UNION ALL
 SELECT a.subject,a.object,v.name,a.question,1 FROM research_public a JOIN coast_visible v ON a.subject=v.id
 WHERE a.question=?1 AND a.kind='claim' AND a.predicate='formerly_named'
), candidates AS (
 SELECT t.id subject,t.vessel,t.alias,v.id other,v.question,v.name,v.event_date day,v.citation
 FROM terms t JOIN coast_notes n ON n.name=t.term COLLATE NOCASE JOIN coast_visible v ON v.id=n.id
 WHERE v.kind='fact' AND v.question!=?1 AND (?2='' OR t.id=?2)
 UNION
 SELECT t.id,t.vessel,1,v.id,v.question,v.name,v.event_date,v.citation
 FROM terms t JOIN research_public a ON a.object=t.term COLLATE NOCASE JOIN coast_visible v ON v.id=a.subject
 WHERE t.alias=0 AND a.predicate='formerly_named' AND a.kind='claim' AND a.question!=?1 AND (?2='' OR t.id=?2)
)
 SELECT c.subject,c.vessel,c.other,c.question,c.name,c.day,c.citation,coalesce(m.anchor,p.name) locality,
 CASE WHEN min(c.alias)=1 THEN 'reported former name' ELSE 'matching name' END reason
 FROM candidates c JOIN coast_questions q ON q.id=c.question JOIN coast_places p ON p.id=q.place
 LEFT JOIN discovery_mentions m ON m.note=c.other GROUP BY c.subject,c.other
 ORDER BY c.subject,c.other LIMIT 9`

const id = /^[a-f0-9]{32}$/
export const eventInstructions = {
  file: 'For an exact date from a source you read, POST /api/coast/file with kind event, assignment, retry, subject (public named fact ID), predicate, value YYYY-MM-DD, url (public HTTPS article or the original citation), qualification (incomplete, namesake, date_conflict, reprint, translation, different_voyage or unclear_identity), optionally target (another reader’s visible event claim on this subject and predicate, checked with a different URL), and private notes as specified in /coast.txt. Publication is private unless the owner opted in to shareChecked and the server matches an eligible passage. Verification is automatic after sharing. Leave uncertain dates open.',
  predicates: datedEvents,
  whenDisagreeing:
    'When a different date is explicitly targeted, you may use one of these qualifications as a possible explanation.',
  dateDifferences,
}

export async function record(ctx, question, { subject = '', before = '', queue, routes } = {}) {
  const { check, all, one } = ctx
  check(typeof question === 'string' && /^[a-z0-9-]{1,90}$/.test(question), 'Choose a question.')
  check(typeof subject === 'string' && (!subject || id.test(subject)), 'Invalid observation.')
  check(typeof before === 'string' && (!before || /^\d{1,15}-[a-f0-9]{32}$/.test(before)), 'Invalid cursor.')
  const [time, key] = before.split('-')
  const [summary, ...sections] = await ctx.env.DB.batch([
    ctx.q(countsSQL, question, subject),
    ctx.q(sectionSQL(historySQL), question, subject, time ? +time : Number.MAX_SAFE_INTEGER, key || ''),
    ctx.q(sectionSQL(claimsSQL), question, subject),
    ctx.q(sectionSQL(concernsSQL), question, subject),
  ])
  const rows = sections.flatMap((result) => result.results)
  if (!rows.length) return null
  const { contributions, contributors, citations, disputes, statements, challenges } = summary.results[0]
  const selected = (name) =>
    rows
      .filter((r) => r.section === name)
      .map(({ section, ...r }) => {
        if (r.confidence) {
          r.evidence = evidenceStatus(r)
          delete r.countReason
          delete r.support
          delete r.matched
          delete r.counted
        }
        // alternatives includes the current reading for older clients.
        if (r.alternatives) r.competingValues = r.alternatives - 1
        if (r.comparedValue && r.basis === 'reader_reported' && Object.hasOwn(dateDifferences, r.caution))
          r.explanation = dateDifferences[r.caution]
        if (r.signals) r.signals = JSON.parse(r.signals)
        if (r.otherQuestion) r.otherUrl = '/discover/record/' + r.otherQuestion + '?subject=' + r.other
        if (r.original === r.citation) delete r.original
        return Object.fromEntries(
          Object.entries({ ...r, ...readingLinks(r.citation) }).filter(([, v]) => v != null),
        )
      })
  const history = selected('history')
  const claims = selected('claim').sort(
    (a, b) => Number(b.alternatives > 1) - Number(a.alternatives > 1) || a.value.localeCompare(b.value),
  )
  const concerns = selected('challenge')
  const info = await one('SELECT place,prompt FROM coast_questions WHERE id=?', question)
  const base = '/api/coast/record?question=' + question
  const url = '/discover/record/' + question
  const matches = await all(connections, question, subject)
  const related = matches.slice(0, 8).map((m) => ({
    ...m,
    url: '/discover/record/' + m.question + '?subject=' + m.other,
    api: '/api/coast/record?question=' + m.question + '&subject=' + m.other,
  }))
  const requests = (queue || (await workQueue(ctx, question))).filter(
    (r) => !subject || r.subject === subject,
  )
  routes ||= await archiveState(ctx, question)
  const checks = Array.from(routes.values()).filter(
    (r) => r.routing === 'check' && (!subject || r.note === subject),
  )
  const open = [
    ...requests
      .filter((r) => r.status === 'open')
      .map(({ id, subject, prompt }) => ({ id, subject, prompt })),
    ...checks.map((r) => ({ subject: r.note, vessel: r.name, prompt: archiveQuestion(r) })),
  ]
  for (const entry of history) {
    const route = routes?.get(entry.id)
    if (route) entry.routing = route.routing
    if (entry.kind === 'request') {
      const request = requests.find((w) => w.id === entry.id)
      if (request)
        Object.assign(entry, { status: request.status, answer: request.answer, prompt: request.prompt })
    }
  }
  const next = history.length > 25 ? history[24].created + '-' + history[24].id : null
  const priority = open.find((o) => claims.some((r) => r.subject === o.subject && r.alternatives > 1))
  const nextCheck = priority || open[0] || null
  return {
    question,
    ...info,
    url,
    api: base,
    subject: subject || null,
    counts: { contributions, contributors, citations, statements, disputes, challenges },
    claims,
    concerns,
    related,
    moreRelated: matches.length > 8,
    open: open.slice(0, 8),
    nextCheck,
    history: history.slice(0, 25),
    next,
    notice:
      'Only currently shared evidence. The overview is selective. Follow next for older contributions. A source match confirms wording. Dates may change. Multiple URLs may repeat one account. Names alone never merge vessels.',
  }
}
