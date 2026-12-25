-- Migration 15. A claim about a dated place needs a day and broad area
-- on the same eligible receipt, for the same stage. The two rows already
-- passed the contributor, publisher, document and copy checks. Keep the
-- item keys so readers can trace a joint statement through the ledger.
CREATE VIEW IF NOT EXISTS campaign_incident_days AS
 SELECT d.question,d.item,d.field,substr(d.field,1,length(d.field)-5) stage,d.value day
 FROM campaign_fields d WHERE d.counted=1 AND d.field IN (
 'grounding.date','sinking.date','collision.date','capsizing.date','loss.date',
 'abandonment.date','fire.date','attack.date','disappearance.date'
 );
CREATE VIEW IF NOT EXISTS campaign_pairs AS
 SELECT d.question,d.item,d.stage,d.day,g.field,g.value
 FROM campaign_incident_days d JOIN campaign_fields g
 ON g.item=d.item AND g.question=d.question AND g.counted=1
 AND g.field IN (d.stage||'.region',d.stage||'.country',d.stage||'.water');

-- The open question controls the next assignment. An inquiry's index date,
-- a salvage site, an area alone, or matching names cannot settle it. Extension
-- means seek another stage. It does not mean the historical fact is settled.
CREATE VIEW IF NOT EXISTS campaign_goal AS
 SELECT c.question,
 CASE WHEN c.focus='location' THEN EXISTS (
   SELECT 1 FROM campaign_pairs j WHERE j.question=c.question
   GROUP BY j.field,j.day,j.value HAVING count(*)>=2
 ) WHEN c.focus IN ('date','interpretation') THEN EXISTS (
   SELECT 1 FROM campaign_incident_days d WHERE d.question=c.question
   GROUP BY d.field,d.day HAVING count(*)>=2
 ) ELSE 0 END AS ready
 FROM campaign_cases c;

-- Reconciliation replaces a single progress row inside the publication
-- transaction. Apply the current rule there so every reader and the queue
-- see the same decision, including after withdrawal, appeal or revocation.
CREATE TRIGGER IF NOT EXISTS campaign_stage_check AFTER INSERT ON campaign_progress
BEGIN
 UPDATE campaign_progress SET backed=CASE WHEN NEW.disputed=1 THEN 0 ELSE
 coalesce((SELECT ready FROM campaign_goal WHERE question=NEW.question),0) END
 WHERE question=NEW.question;
END;
UPDATE campaign_progress SET backed=CASE WHEN disputed=1 THEN 0 ELSE
 coalesce((SELECT ready FROM campaign_goal WHERE question=campaign_progress.question),0) END;

