// Only the authenticated operator router may call this module. A reviewer
// selects an existing, live claim. No free-form public text or point amounts.
const reasons = {
  support: ['incident_area', 'document_checked', 'independent_record', 'identity_checked'],
  decline: ['insufficient_evidence', 'copied_account', 'different_vessel', 'wrong_event'],
  supersede: ['different_stage', 'later_observation', 'time_zone', 'publication_date', 'primary_record'],
  reopen: ['new_evidence', 'review_error'],
}
const invalid = (status = 400) =>
  Response.json({ error: 'Check the evidence and current revision.' }, { status })
const key = (value) => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
export async function review(req, env, actor) {
  const statement = (sql, ...values) => env.DB.prepare(sql).bind(...values)
  if (!key(actor)) return invalid(403)
  if (req.method === 'GET') {
    const url = new URL(req.url)
    const history = url.searchParams.get('history') === '1'
    const first = url.searchParams.get('first') === '1'
    if (first && history) return invalid()
    const cursor =
      url.searchParams.get(first ? 'after' : 'before') || String(first ? 0 : Number.MAX_SAFE_INTEGER)
    if (!/^\d{1,16}$/.test(cursor) || !Number.isSafeInteger(+cursor)) return invalid()
    // Pick one pending, reviewable citation per new author before applying
    // pagination. A burst of submissions never takes the next author's turn.
    const selection = first
      ? `seq>?2 AND seq IN (
     SELECT min(a.seq) FROM recognition_assessed a JOIN verified_people v ON v.id=a.person
     WHERE a.kind IN ('fact','claim') AND a.citation IS NOT NULL AND a.basis<>'reference_only'
     AND coalesce(a.verdict,'reopen')='reopen'
     AND NOT EXISTS (SELECT 1 FROM recognition_current fix WHERE fix.replacement=a.id)
     AND NOT EXISTS (SELECT 1 FROM recognition_ledger l WHERE l.person=a.person AND l.delta>0)
     GROUP BY a.person)`
      : 'seq<?2'
    const { results } = await statement(
      `SELECT id,kind,question,subject,predicate,value,citation,byline,status,vessel,area,trip,points,
   EXISTS(SELECT 1 FROM recognition_entries e JOIN recognition_entries b ON b.id=e.target
   WHERE e.id=f.id AND e.subject=b.subject AND e.predicate=b.predicate AND lower(e.value)=lower(b.value)
   AND e.source<>b.source AND e.fingerprint<>b.fingerprint AND e.basis<>'reference_only' AND b.person<>e.person AND b.person<>?1) canCheck,
   EXISTS(SELECT 1 FROM discovery_mentions m WHERE m.note=f.id AND m.role='town' AND f.origin IS NOT NULL
   AND f.vessel IS NOT NULL AND length(f.value)=10 AND f.predicate<>'mention') canPlace,
   EXISTS(SELECT 1 FROM identity_readings i,json_each(i.reasons) x
   WHERE i.id=f.id AND i.verdict='same' AND i.dimension='vessel' AND x.value='distinct_source_series') canIdentify,
   (SELECT json_group_array(json_object('id',b.id,'value',b.value,'citation',b.citation,'byline',b.byline))
   FROM recognition_feed b JOIN recognition_entries raw ON raw.id=f.id JOIN recognition_entries alt ON alt.id=b.id
   WHERE f.kind='claim' AND b.subject=f.subject AND b.predicate=f.predicate AND lower(b.value)<>lower(f.value)
   AND b.kind='claim' AND f.basis<>'reference_only' AND b.basis<>'reference_only' AND f.source<>b.source
   AND b.person<>?1 AND coalesce(b.verdict,'') NOT IN ('supersede','decline')
   AND (f.basis='reader_reported' OR raw.target=b.id OR alt.target=f.id)
   AND NOT EXISTS(SELECT 1 FROM recognition_current c WHERE c.replacement=b.id)) alternatives,
   basis,coalesce(revision,0) revision,verdict,reason,seq FROM recognition_feed f
   WHERE person<>?1 AND ${selection} AND kind<>'request'
   AND NOT EXISTS(SELECT 1 FROM recognition_current fix WHERE fix.replacement=f.id)
   AND (verdict IS NOT NULL AND verdict<>'reopen')=?3
   ORDER BY seq ${first ? 'ASC' : 'DESC'} LIMIT 26`,
      actor,
      +cursor,
      +history,
    ).all()
    return Response.json({
      items: results.slice(0, 25).map((row) => ({ ...row, alternatives: JSON.parse(row.alternatives) })),
      next: results.length > 25 ? results[24].seq : null,
      reasons,
    })
  }
  if (
    req.method !== 'POST' ||
    req.headers.get('origin') !== new URL(req.url).origin ||
    req.headers.get('content-type') !== 'application/json'
  )
    return invalid(403)
  if (!/^[1-9]\d{0,2}$/.test(req.headers.get('content-length') || '')) return invalid(413)
  const body = await req.json().catch(() => null)
  const { item, verdict, reason, replacement = null, revision } = body || {}
  if (
    !key(item) ||
    typeof verdict !== 'string' ||
    !Object.hasOwn(reasons, verdict) ||
    !reasons[verdict].includes(reason) ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    (verdict === 'supersede' ? !key(replacement) : replacement !== null) ||
    Object.keys(body).some((k) => !['item', 'verdict', 'reason', 'replacement', 'revision'].includes(k))
  )
    return invalid()
  // Compare and append in one statement. Withdrawals, rival decisions, cycles
  // and retries cannot race a separate read/validate/write sequence.
  const at = Date.now()
  await statement(
    `INSERT INTO recognition_reviews(item,actor,verdict,reason,replacement,prior,at)
 SELECT a.id,?1,?2,?3,?4,?5,?6 FROM recognition_assessed a
 LEFT JOIN recognition_assessed b ON b.id=?4
 LEFT JOIN recognition_entries prev ON prev.id=a.target
 WHERE a.id=?7 AND a.person<>?1 AND a.kind<>'request' AND coalesce(a.revision,0)=?5
 AND (coalesce(a.verdict,'')<>?2 OR (a.verdict='support' AND a.reason<>?3)) AND NOT EXISTS(SELECT 1 FROM recognition_current d WHERE d.replacement=a.id)
 AND (
 (?2='reopen' AND a.revision IS NOT NULL)
 OR (?2='decline')
 OR (?2='support' AND (
  (?3='incident_area' AND a.kind='fact' AND a.predicate<>'mention' AND a.origin IS NOT NULL
    AND EXISTS(SELECT 1 FROM discovery_mentions m JOIN coast_notes n ON n.id=m.note
    WHERE m.note=a.id AND m.role='town' AND n.name IS NOT NULL AND length(n.event_date)=10))
  OR (?3='document_checked' AND a.kind IN ('claim','fact') AND a.citation IS NOT NULL AND a.basis<>'reference_only')
  OR (?3='identity_checked' AND a.kind='identity' AND a.value='same' AND a.predicate='vessel'
      AND EXISTS(SELECT 1 FROM identity_readings i,json_each(i.reasons) x
        WHERE i.id=a.id AND x.value='distinct_source_series'))
  OR (?3='independent_record' AND a.kind='claim' AND a.citation IS NOT NULL AND a.person<>prev.person
   AND prev.person<>?1 AND a.predicate=prev.predicate AND lower(a.value)=lower(prev.value)
   AND a.source<>prev.source AND a.fingerprint<>prev.fingerprint AND a.basis<>'reference_only')))
 OR (?2='supersede' AND a.kind='claim' AND b.kind='claim' AND a.basis<>'reference_only'
  AND b.basis<>'reference_only' AND a.subject=b.subject AND a.predicate=b.predicate
  AND lower(a.value)<>lower(b.value) AND a.source<>b.source AND b.person<>?1
  AND coalesce(b.verdict,'') NOT IN ('supersede','decline')
  AND NOT EXISTS(SELECT 1 FROM recognition_current c WHERE c.replacement=b.id)
  AND (a.basis='reader_reported' OR b.target=a.id OR a.target=b.id)))
 ON CONFLICT(item,prior) DO NOTHING`,
    actor,
    verdict,
    reason,
    replacement,
    revision,
    at,
    item,
  ).run()
  const receipt = await statement(
    `SELECT r.seq revision FROM recognition_current r
 JOIN recognition_entries a ON a.id=r.item WHERE r.item=? AND r.prior=? AND r.actor=?
 AND r.verdict=? AND r.reason=? AND r.replacement IS ?`,
    item,
    revision,
    actor,
    verdict,
    reason,
    replacement,
  ).first()
  return receipt ? Response.json({ ok: true, ...receipt }) : invalid(409)
}
