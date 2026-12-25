-- Migration 17. Changing the retrieval path must not clear a hold.
-- Same clean URL, document identity, reader, complete publisher sentence,
-- question, stage and exact typed fields. Do not propagate page errors or
-- corrections into unrelated records in the same article.
DROP VIEW IF EXISTS campaign_proof_group;
CREATE VIEW IF NOT EXISTS campaign_proof_group AS
 SELECT a.note anchor, c.note member FROM campaign_receipts a JOIN campaign_receipts c
 ON c.question=a.question AND c.quote=a.quote AND c.version=a.version AND c.document=a.document
 AND (a.method=c.method OR (a.method IN ('direct','parallel') AND c.method IN ('direct','parallel')))
 AND c.claims=a.claims AND c.event=a.event AND c.confidence=a.confidence
 JOIN coast_notes n ON n.id=a.note JOIN coast_notes u ON u.id=c.note AND u.citation=n.citation;
CREATE INDEX IF NOT EXISTS campaign_reader_quote ON campaign_receipts(question,quote,document,version);

-- If both projections already exist, a later access failure must never
-- reactivate the held twin. Only a dated positive result can change support.
-- Preserve all checks. Project the latest attempt and latest comparable
-- observation separately. Recompute only questions whose eligibility flips.
CREATE TABLE IF NOT EXISTS campaign_reunite(
 item TEXT PRIMARY KEY REFERENCES campaign_receipts(note), question TEXT NOT NULL,
 latest INTEGER NOT NULL, observed INTEGER NOT NULL,
 outcome TEXT NOT NULL, paused TEXT, compared INTEGER, changed INTEGER NOT NULL
);
INSERT OR REPLACE INTO campaign_reunite
 WITH matches AS (
 SELECT g.anchor item, r.question, max(k.seq) latest,
   max(CASE WHEN k.proof IS NOT NULL THEN k.seq END) compared
 FROM campaign_rechecks k JOIN campaign_proof_group g ON g.member=k.item
 JOIN campaign_receipts r ON r.note=g.anchor
 WHERE r.confidence='reading' AND r.method IN ('direct','parallel')
 GROUP BY g.anchor,r.question),
 observations AS (
 SELECT m.item,m.question,l.seq,l.observed,l.result,
    CASE WHEN v.result IN ('changed','withdrawn') THEN v.result END paused,v.observed compared
 FROM matches m JOIN campaign_rechecks l ON l.seq=m.latest
 LEFT JOIN campaign_rechecks v ON v.seq=m.compared)
 SELECT o.item,o.question,o.seq,o.observed,o.result,o.paused,o.compared,
  (h.paused IS NULL)<>(o.paused IS NULL)
 FROM observations o LEFT JOIN campaign_checks h ON h.item=o.item
 WHERE h.latest IS NOT o.seq OR h.paused IS NOT o.paused OR h.compared IS NOT o.compared;
INSERT OR REPLACE INTO campaign_checks(item,latest,observed,outcome,paused,compared)
 SELECT item,latest,observed,outcome,paused,compared FROM campaign_reunite;
INSERT INTO recognition_refresh(question,cause)
 SELECT DISTINCT question,'publisher_check' FROM campaign_reunite WHERE changed=1;
DROP TABLE campaign_reunite;
