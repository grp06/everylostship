-- Migration 14. A document reference supplies no quotation or claim.
DROP VIEW IF EXISTS contribution_feed;
CREATE VIEW IF NOT EXISTS contribution_feed AS
 SELECT f.* FROM community_feed f
 UNION ALL
 SELECT e.id,e.person,e.subject,e.question,e.kind,e.predicate,NULL,e.citation,e.source,
 CASE WHEN s.item IS NOT NULL THEN 'library_reading'
      WHEN r.confidence='reading' THEN 'overlapping_reading'
      WHEN r.confidence='reference' THEN 'document_link'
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

-- Offer the latest pending lead. A new public attempt after a
-- referral consumes that prompt. Private work cannot affect routing.
CREATE INDEX IF NOT EXISTS campaign_pending_link ON campaign_receipts(question,confidence,document);
CREATE VIEW IF NOT EXISTS campaign_followup AS
 SELECT r.question,r.note,r.person,r.citation,r.seq
 FROM campaign_public r
 WHERE r.confidence='reference' AND r.eligibility='eligible'
 AND NOT EXISTS(SELECT 1 FROM campaign_public a WHERE a.question=r.question
 AND a.document=r.document AND a.eligibility='eligible' AND a.confidence!='reference')
 AND NOT EXISTS(SELECT 1 FROM campaign_activity d WHERE d.question=r.question AND d.at>=r.created);
