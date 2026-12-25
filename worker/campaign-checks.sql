-- Migration 16. Keep the dated original immutable. A fresh retrieval can
-- suspend support but can never transfer an old vote to newly printed words.
-- Identity belongs to the reading. The same URI may be a book with many ships.
CREATE TABLE IF NOT EXISTS campaign_rechecks(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL REFERENCES campaign_receipts(note),
 owner TEXT UNIQUE NOT NULL, observed INTEGER NOT NULL, result TEXT NOT NULL
 CHECK(result IN('same','changed','withdrawn','unavailable','inconclusive')),
 reader INTEGER NOT NULL CHECK(reader>0), proof TEXT, flipped INTEGER NOT NULL CHECK(flipped IN (0,1)),
 CHECK((proof IS NOT NULL AND length(proof)=64 AND proof NOT GLOB '*[^a-f0-9]*' AND result IN('withdrawn','changed','same'))
 OR (proof IS NULL AND result IN('unavailable','inconclusive')))
);
CREATE INDEX IF NOT EXISTS campaign_check_history ON campaign_rechecks(item,seq DESC);
CREATE TRIGGER IF NOT EXISTS campaign_checks_immutable BEFORE UPDATE ON campaign_rechecks
BEGIN
 SELECT RAISE(ABORT,'Append a new check');
END;
CREATE TRIGGER IF NOT EXISTS campaign_checks_retained BEFORE DELETE ON campaign_rechecks
BEGIN
 SELECT RAISE(ABORT,'Retain the check history');
END;

-- Only a public, currently visible reading can be leased. Opaque tokens
-- keep late completions from overriding a newer observation on another Worker.
CREATE TABLE IF NOT EXISTS campaign_reopening(
 item TEXT PRIMARY KEY REFERENCES campaign_receipts(note), owner TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS campaign_reopening_expiry ON campaign_reopening(expires);
CREATE INDEX IF NOT EXISTS campaign_doc_check ON campaign_receipts(document,note);

-- Keep the projection with the original reading. An old identical copy
-- may become first on withdrawal. It cannot revive the superseded source.
CREATE VIEW IF NOT EXISTS campaign_proof_group AS
 SELECT a.note anchor, c.note member FROM campaign_receipts a JOIN campaign_receipts c
 ON c.question=a.question AND c.method=a.method AND c.version=a.version AND c.document=a.document
 AND c.quote=a.quote AND c.claims=a.claims AND c.event=a.event AND c.confidence=a.confidence
 JOIN coast_notes n ON n.id=a.note JOIN coast_notes u ON u.id=c.note AND u.citation=n.citation;
CREATE TABLE IF NOT EXISTS campaign_checks(
 item TEXT PRIMARY KEY REFERENCES campaign_receipts(note), latest INTEGER NOT NULL REFERENCES campaign_rechecks(seq),
 observed INTEGER NOT NULL, outcome TEXT NOT NULL, paused TEXT, compared INTEGER
);
CREATE INDEX IF NOT EXISTS campaign_revisit ON campaign_checks(observed);
CREATE INDEX IF NOT EXISTS campaign_same_proof ON campaign_receipts(question,method,version,quote);

-- A stale cached copy filed after the comparison inherits the hold.
-- Only another positive observation can restore it. No private copy is
-- opened. Even when the original is later removed, the evidence remains stale.
CREATE TRIGGER IF NOT EXISTS campaign_prior_check AFTER INSERT ON campaign_receipts
WHEN NEW.confidence='reading'
BEGIN
 INSERT OR IGNORE INTO campaign_checks(item,latest,observed,outcome,paused,compared)
 SELECT NEW.note,h.latest,h.observed,h.outcome,h.paused,h.compared
 FROM campaign_proof_group g JOIN campaign_checks h ON h.item=g.member
 WHERE g.anchor=NEW.note AND g.member<>NEW.note
 ORDER BY h.latest DESC LIMIT 1;
END;

-- Statements, support, points, ledger reversals, incident pairs, assignment
-- status and bylines belong to the existing atomic projection. Keep the
-- immutable historical note public while withholding its live fields.
DROP VIEW IF EXISTS campaign_public;
CREATE VIEW IF NOT EXISTS campaign_public AS
 SELECT c.note,e.person,e.question,e.seq,e.citation,e.source,e.created,e.task,
 v.record,c.series,c.event,c.confidence,c.version,c.method,c.document,c.quote,
 c.content,c.overlap,c.claims,CASE WHEN e.verdict IN ('supersede','decline')
 THEN 'excluded' WHEN h.paused IS NOT NULL THEN 'source changed' WHEN z.id IS NULL THEN 'unverified' ELSE 'eligible' END eligibility,
 h.outcome last_result,h.observed checked_at,h.paused,h.compared verified_at
 FROM campaign_receipts c JOIN recognition_assessed e ON e.id=c.note AND e.question=c.question
 JOIN coast_sources v ON v.id=e.source LEFT JOIN verified_people z ON z.id=e.person
 LEFT JOIN campaign_checks h ON h.item=c.note;

DROP VIEW IF EXISTS contribution_feed;
CREATE VIEW IF NOT EXISTS contribution_feed AS
 SELECT f.* FROM community_feed f
 UNION ALL
 SELECT e.id,e.person,e.subject,e.question,e.kind,e.predicate,NULL,e.citation,e.source,
 CASE WHEN v.paused IS NOT NULL THEN 'source_changed'
      WHEN s.item IS NOT NULL THEN 'library_reading'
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
 LEFT JOIN campaign_checks v ON v.item=e.id
 WHERE e.kind='fact';

-- A weakened row cannot stay on the board or count as an eligible lead.
-- Pause all copies of precisely this reading, even in a currently hidden
-- duplicate. A different paragraph of the same publication remains distinct.
CREATE TRIGGER IF NOT EXISTS campaign_apply_check AFTER INSERT ON campaign_rechecks
BEGIN
 INSERT OR REPLACE INTO campaign_checks(item,latest,observed,outcome,paused,compared)
 SELECT g.member,NEW.seq,NEW.observed,NEW.result,
 CASE WHEN NEW.result='same' THEN NULL
 WHEN NEW.result IN ('withdrawn','changed') THEN NEW.result ELSE h.paused END,
 CASE WHEN NEW.result IN ('withdrawn','changed','same') THEN NEW.observed ELSE h.compared END
 FROM campaign_proof_group g LEFT JOIN campaign_checks h ON h.item=g.member
 WHERE g.anchor=NEW.item;
 -- Refresh the graph only on a hold or a release. A positive comparison
 -- on a current reading must not move it to the top of the public queue.
 INSERT INTO recognition_refresh
 SELECT r.question,'source_'||NEW.result FROM campaign_receipts r WHERE r.note=NEW.item
 AND NEW.flipped=1;
END;
