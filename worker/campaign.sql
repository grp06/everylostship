-- Migration 11. The library stays read-only. Its dated catalog records are
-- anchors, not evidence. A name or a possible connection is never a join key.
-- Use the notebook's ownership, visibility, deduplication, operator holds,
-- recognition and credit ledger. There is no new public identity or map feature.
INSERT OR IGNORE INTO coast_places(id,name,parent,aliases)
 VALUES ('grid-library','Research library',NULL,'[]');

CREATE TABLE IF NOT EXISTS campaign_cases(
 question TEXT PRIMARY KEY REFERENCES coast_questions, brief TEXT UNIQUE NOT NULL,
 slug TEXT UNIQUE NOT NULL, vessel TEXT NOT NULL, year INTEGER NOT NULL,
 catalog_date TEXT, focus TEXT NOT NULL, edition TEXT NOT NULL, snapshot TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS campaign_assignments(
 task TEXT PRIMARY KEY REFERENCES coast_tasks, question TEXT NOT NULL REFERENCES campaign_cases,
 lane TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL, stamp TEXT NOT NULL,
 revision INTEGER NOT NULL, blind INTEGER NOT NULL CHECK(blind IN (0,1)), public INTEGER NOT NULL CHECK(public IN (0,1))
);
CREATE INDEX IF NOT EXISTS campaign_lane ON campaign_assignments(question,lane,expires);
CREATE INDEX IF NOT EXISTS campaign_expiry ON campaign_assignments(expires);
CREATE TABLE IF NOT EXISTS campaign_reports(
 task TEXT PRIMARY KEY REFERENCES campaign_assignments,
 note TEXT UNIQUE REFERENCES coast_notes, payload TEXT NOT NULL, outcome TEXT NOT NULL, completed INTEGER NOT NULL
);
-- A receipt binds typed claims to independently retrieved text. The notebook
-- retains the private excerpt. Only enum codes, normalized dates and vetted
-- broad names are eligible for projection, never the excerpt or free text.
CREATE TABLE IF NOT EXISTS campaign_receipts(
 note TEXT PRIMARY KEY REFERENCES coast_notes, question TEXT NOT NULL REFERENCES campaign_cases,
 document TEXT NOT NULL, series TEXT, event TEXT, confidence TEXT NOT NULL,
 method TEXT NOT NULL, version INTEGER NOT NULL, content TEXT NOT NULL, quote TEXT NOT NULL,
 overlap TEXT NOT NULL CHECK(json_valid(overlap)), claims TEXT NOT NULL CHECK(json_valid(claims))
);
CREATE INDEX IF NOT EXISTS campaign_series ON campaign_receipts(question,series);
CREATE INDEX IF NOT EXISTS campaign_document ON campaign_receipts(question,document);
CREATE TRIGGER IF NOT EXISTS campaign_immutable BEFORE UPDATE ON campaign_receipts
BEGIN
 SELECT RAISE(ABORT,'Withdraw or replace a citation');
END;
CREATE TRIGGER IF NOT EXISTS campaign_retained BEFORE DELETE ON campaign_receipts
BEGIN
 SELECT RAISE(ABORT,'Retain the original receipt');
END;
CREATE UNIQUE INDEX IF NOT EXISTS campaign_single ON coast_notes(task) WHERE retry='campaign';
CREATE INDEX IF NOT EXISTS campaign_refresh_lookup ON coast_tasks(question,run,id);
CREATE TABLE IF NOT EXISTS campaign_support(
 question TEXT NOT NULL, item TEXT PRIMARY KEY, person TEXT NOT NULL,
 family TEXT NOT NULL, document TEXT NOT NULL, fingerprint TEXT NOT NULL, seq INTEGER NOT NULL,
 UNIQUE(question,person), UNIQUE(question,family), UNIQUE(question,document), UNIQUE(question,fingerprint)
);
CREATE TABLE IF NOT EXISTS campaign_fields(
 question TEXT NOT NULL, item TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL,
 person TEXT NOT NULL, counted INTEGER NOT NULL CHECK(counted IN (0,1)), seq INTEGER NOT NULL,
 PRIMARY KEY(item,field)
);
CREATE INDEX IF NOT EXISTS campaign_reading ON campaign_fields(question,field,value,counted);
CREATE TABLE IF NOT EXISTS campaign_attempts(
 task TEXT PRIMARY KEY REFERENCES campaign_assignments, question TEXT NOT NULL, route TEXT NOT NULL,
 outcome TEXT NOT NULL, at INTEGER NOT NULL, note TEXT UNIQUE NOT NULL REFERENCES coast_notes
);
CREATE INDEX IF NOT EXISTS campaign_route ON campaign_attempts(question,route,at);
CREATE INDEX IF NOT EXISTS campaign_attempt_window ON campaign_attempts(at);
CREATE TABLE IF NOT EXISTS campaign_progress(
 question TEXT PRIMARY KEY, revision INTEGER NOT NULL, citations INTEGER NOT NULL,
 attempts INTEGER NOT NULL, checked INTEGER NOT NULL, disputed INTEGER NOT NULL,
 backed INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS campaign_recent ON campaign_progress(updated,question);

-- Ignore anonymous coverage, revoked grants and unpublished drafts everywhere,
-- including the adverse case where the oldest visible copy disappears.
CREATE VIEW IF NOT EXISTS campaign_public AS
 SELECT c.note,e.person,e.question,e.seq,e.citation,e.source,e.created,e.task,
 v.record,c.series,c.event,c.confidence,c.version,c.method,c.document,c.quote,
 c.content,c.overlap,c.claims,CASE WHEN e.verdict IN ('supersede','decline')
 THEN 'excluded' WHEN z.id IS NULL THEN 'unverified' ELSE 'eligible' END eligibility
 FROM campaign_receipts c JOIN recognition_assessed e ON e.id=c.note AND e.question=c.question
 JOIN coast_sources v ON v.id=e.source LEFT JOIN verified_people z ON z.id=e.person;

CREATE VIEW IF NOT EXISTS campaign_work AS
 SELECT r.note,r.question,r.person,r.series,r.document,r.quote,r.content,r.overlap,r.seq,r.claims
 FROM campaign_public r WHERE r.eligibility='eligible' AND r.confidence='reading' AND r.series IS NOT NULL;

-- Members of the same contributor or publisher family cannot vote twice.
-- Compare the entire document, the selected sentence, and overlapping text
-- regardless of the submitted URL or field. A different sign is not a new source.
-- Greedy by original publication. A copy that lost its vote must not
-- reserve that person's *next* reading, or the publisher of an unrelated
-- original. Check earlier accepted rows as the ordered insert executes.
CREATE TRIGGER IF NOT EXISTS campaign_no_copy BEFORE INSERT ON campaign_support
WHEN EXISTS(SELECT 1 FROM campaign_support s JOIN campaign_receipts b ON b.note=s.item
 JOIN campaign_receipts a ON a.note=NEW.item
 WHERE s.question=NEW.question AND (
   b.content=a.content OR EXISTS(
     SELECT 1 FROM json_each(b.overlap) x JOIN json_each(a.overlap) y ON x.value=y.value)))
BEGIN
 SELECT RAISE(IGNORE);
END;

CREATE VIEW IF NOT EXISTS campaign_readings AS
 SELECT f.*,coalesce((SELECT sum(x.counted) FROM campaign_fields x
 WHERE x.question=f.question AND x.field=f.field AND x.value=f.value),0) support,
 EXISTS(SELECT 1 FROM campaign_fields x WHERE x.question=f.question AND x.field=f.field
 AND x.value<>f.value AND x.counted=1) differs
 FROM campaign_fields f;
-- One discovery and one independent check per research question. A real
-- disagreement is useful even if three other sources say the same thing.
-- A duplicate link, unchecked reading or arbitrary conflicting value earns zero.
CREATE VIEW IF NOT EXISTS campaign_credit AS
 SELECT 'campaign:'||s.question||':first' slot,s.item,s.item via,s.person,s.question,
 'finding' rule,5 points,s.seq priority FROM campaign_support s
 UNION ALL
 SELECT 'campaign:'||s.question||':test',s.item,s.item,s.person,s.question,
 CASE WHEN EXISTS (SELECT 1 FROM campaign_fields f JOIN campaign_fields b
 ON f.question=b.question AND f.field=b.field AND f.value<>b.value AND b.counted=1 AND b.seq<f.seq
 WHERE f.item=s.item) THEN 'challenge' ELSE 'corroboration' END,5,s.seq
 FROM campaign_support s WHERE EXISTS(SELECT 1 FROM campaign_fields f JOIN campaign_fields b
 ON f.question=b.question AND f.field=b.field AND b.counted=1 AND b.seq<f.seq
 WHERE f.item=s.item AND f.field NOT LIKE '%.year' AND f.field NOT LIKE 'vessel.%');

CREATE VIEW IF NOT EXISTS campaign_winners AS
 SELECT c.* FROM campaign_credit c WHERE NOT EXISTS
 (SELECT 1 FROM campaign_credit b WHERE b.question=c.question AND b.slot=c.slot AND b.priority<c.priority);

-- recognition_reconcile removes its refresh row as its final operation, after
-- recomputing the notebook, verification, awards and visibility. Join that
-- transaction at this point. Keep the cause available for automatic reversals.
-- Campaign slots are disjoint from existing recognition slots.
CREATE TRIGGER IF NOT EXISTS campaign_reconcile BEFORE DELETE ON recognition_refresh
WHEN EXISTS (SELECT 1 FROM campaign_cases WHERE question=OLD.question)
BEGIN
 DELETE FROM campaign_support WHERE question=OLD.question;
 DELETE FROM campaign_fields WHERE question=OLD.question;
 INSERT OR IGNORE INTO campaign_support
 SELECT question,note,person,series,document,quote,seq FROM campaign_work
 WHERE question=OLD.question ORDER BY seq,note;
 INSERT INTO campaign_fields
 SELECT a.question,a.note,x.key,x.value,a.person,s.item IS NOT NULL,a.seq
 FROM campaign_public a JOIN json_each(a.claims) x LEFT JOIN campaign_support s ON s.item=a.note
 WHERE a.question=OLD.question AND a.eligibility='eligible';

 DELETE FROM recognition_awards WHERE item IN
 (SELECT note FROM campaign_receipts WHERE question=OLD.question) AND slot GLOB 'campaign:*'
 AND NOT EXISTS(SELECT 1 FROM campaign_winners w WHERE w.slot=recognition_awards.slot
 AND w.item=recognition_awards.item AND w.via=recognition_awards.via
 AND w.rule=recognition_awards.rule AND w.points=recognition_awards.points);
 INSERT OR IGNORE INTO recognition_awards(slot,item,via,person,rule,points,version)
 SELECT slot,item,via,person,rule,points,3 FROM campaign_winners WHERE question=OLD.question;

 INSERT OR REPLACE INTO campaign_progress
 SELECT OLD.question,
 coalesce((SELECT revision+1 FROM campaign_progress WHERE question=OLD.question),1),
 (SELECT count(*) FROM campaign_public WHERE question=OLD.question),
 (SELECT count(*) FROM coast_visible WHERE question=OLD.question AND kind='attempt'),
 (SELECT count(*) FROM campaign_support WHERE question=OLD.question),
 EXISTS(SELECT 1 FROM campaign_readings WHERE question=OLD.question AND counted=1 AND differs=1),
 (SELECT count(DISTINCT field) FROM campaign_readings WHERE question=OLD.question AND counted=1 AND support>=2 AND differs=0
 AND ((field GLOB '*.date' AND (SELECT focus FROM campaign_cases WHERE question=OLD.question)<>'location')
 OR (field GLOB '*.water' OR field GLOB '*.country' OR field GLOB '*.region'))),
 cast(unixepoch('subsec')*1000 AS INTEGER);
END;

-- Attempts are only useful in aggregate. Public frequency is bounded per
-- route and day. The projection never includes the reader or their query.
CREATE TABLE IF NOT EXISTS campaign_scopes(
 run TEXT PRIMARY KEY REFERENCES runs, subject TEXT, area TEXT, intended TEXT NOT NULL, blind INTEGER NOT NULL,
 external INTEGER NOT NULL CHECK(external IN(0,1))
);
CREATE INDEX IF NOT EXISTS campaign_per_question ON campaign_receipts(question,confidence,note);
CREATE INDEX IF NOT EXISTS campaign_aggregate ON campaign_attempts(question,at);
CREATE INDEX IF NOT EXISTS campaign_person ON campaign_support(person,question);
CREATE INDEX IF NOT EXISTS campaign_routing ON campaign_progress(disputed,checked,updated);
CREATE INDEX IF NOT EXISTS campaign_live_by_person ON runs(person,stopped,expires);
CREATE INDEX IF NOT EXISTS campaign_question_route ON coast_tasks(question,finished,method);

-- The first projection owns the versioned anchor. Fixes are added as evidence.
-- A replacement edition of the library must never silently transfer results.
CREATE TRIGGER IF NOT EXISTS campaign_case_fixed BEFORE UPDATE ON campaign_cases
BEGIN
 SELECT RAISE(ABORT,'Reconcile the library edition first');
END;
CREATE TRIGGER IF NOT EXISTS campaign_restricted BEFORE INSERT ON coast_publications
WHEN EXISTS(SELECT 1 FROM coast_notes n JOIN campaign_assignments a ON a.task=n.task
 WHERE n.id=NEW.note AND NOT EXISTS(SELECT 1 FROM campaign_receipts c WHERE c.note=n.id)
 AND NOT EXISTS(SELECT 1 FROM campaign_attempts d WHERE d.note=n.id))
BEGIN
 SELECT RAISE(ABORT,'Only a checked passage or a search outcome can be shared');
END;

CREATE VIEW IF NOT EXISTS campaign_activity AS
 SELECT a.question,a.route,a.outcome,a.at,a.note FROM campaign_attempts a
 JOIN coast_visible v ON v.id=a.note JOIN verified_people p ON p.id=v.person
 WHERE v.kind='attempt';
CREATE VIEW IF NOT EXISTS campaign_live AS
 SELECT x.question,x.lane,x.task,x.public,x.expires,r.id search,r.person,r.expires deadline
 FROM campaign_assignments x JOIN coast_tasks t ON t.id=x.task
 JOIN runs r ON r.id=t.run WHERE r.stopped=0 AND t.finished IS NULL;
