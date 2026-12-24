-- Migration 12. One sequence for the activity page, profile, leaderboard
-- and public detail. A grant, a failed search and an archived draft never
-- generate an entry. No new handle for the owner's run. The research link
-- on a library entry points to the public question, independent of the trip.
-- Read the live eligibility and current ledger, including after withdrawal.
CREATE VIEW IF NOT EXISTS contribution_feed AS
 SELECT f.* FROM community_feed f
 UNION ALL
 SELECT e.id,e.person,e.subject,e.question,e.kind,e.predicate,NULL,e.citation,e.source,
 CASE WHEN s.item IS NOT NULL THEN 'library_reading'
      WHEN r.confidence='reading' THEN 'overlapping_reading'
      WHEN r.method='maib' THEN 'inquiry_link'
      ELSE 'passage_match' END,NULL,
 e.revision,e.verdict,e.reason,e.corrected,NULL,NULL,
 e.seq,p.published,h.handle,coalesce(u.github,u.alias),e.question,
 c.vessel,'Research library',
 coalesce(a.points,0),a.rule,
 CASE WHEN EXISTS(SELECT 1 FROM campaign_readings d WHERE d.item=e.id AND d.counted=1 AND d.differs)
 THEN 'disputed' ELSE 'published' END,
 CASE WHEN a.rule='finding' THEN 'discovery' WHEN a.rule IN ('corroboration','challenge') THEN a.rule ELSE 'source' END,
 1,s.item IS NOT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL
 FROM recognition_assessed e JOIN campaign_receipts r ON r.note=e.id AND r.question=e.question
 JOIN campaign_cases c ON c.question=e.question
 JOIN recognition_publications p ON p.item=e.id JOIN people u ON u.id=e.person
 JOIN contributor_handles h ON h.person=e.person
 LEFT JOIN recognition_awards a ON a.item=e.id AND a.slot GLOB 'campaign:*'
 LEFT JOIN campaign_support s ON s.item=e.id
 WHERE e.kind='fact';
