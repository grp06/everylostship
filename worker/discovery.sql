-- Migration 4. Public question geography is a fixed cell. The circle belongs to its run.
CREATE TABLE IF NOT EXISTS discovery_cells(
 question TEXT PRIMARY KEY REFERENCES coast_questions, y INTEGER NOT NULL CHECK(y BETWEEN -360 AND 359),
 x INTEGER NOT NULL CHECK(x BETWEEN -720 AND 719), UNIQUE(y,x)
);
CREATE TABLE IF NOT EXISTS discovery_context(
 run TEXT PRIMARY KEY REFERENCES runs, anchors TEXT NOT NULL CHECK(json_valid(anchors))
);
CREATE TABLE IF NOT EXISTS discovery_mentions(
 note TEXT PRIMARY KEY REFERENCES coast_notes, anchor TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('town','waters','context','unplaced'))
);
CREATE INDEX IF NOT EXISTS discovery_names ON coast_notes(name COLLATE NOCASE) WHERE kind='fact';
CREATE VIEW IF NOT EXISTS public_cells AS
 SELECT d.y,d.x,q.id AS question,q.place,q.prompt,COUNT(*) AS contributions,
 SUM(v.kind='fact') AS observations,SUM(CASE WHEN v.event='mention' THEN 1 ELSE 0 END) AS mentions,SUM(v.kind='attempt') AS attempts,
 SUM(CASE WHEN m.role='unplaced' THEN 1 ELSE 0 END) AS unplaced
 FROM discovery_cells d JOIN coast_questions q ON q.id=d.question
 JOIN coast_visible v ON v.question=d.question LEFT JOIN discovery_mentions m ON m.note=v.id GROUP BY d.question;


-- Keep interpretations apart from evidence. One active opinion per contributor,
-- unordered reference pair and dimension, even if the endpoints are reversed.
CREATE TABLE IF NOT EXISTS identity_readings(
 id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES coast_tasks, retry TEXT NOT NULL,
 person TEXT NOT NULL REFERENCES people, subject TEXT NOT NULL REFERENCES coast_notes,
 other TEXT REFERENCES coast_notes, ship TEXT, alias_ref TEXT REFERENCES research_items, dimension TEXT NOT NULL CHECK(dimension IN ('vessel','incident','site')),
 verdict TEXT NOT NULL CHECK(verdict IN ('same','different')), pair TEXT NOT NULL,
 reasons TEXT NOT NULL CHECK(json_valid(reasons)), payload TEXT NOT NULL, created INTEGER NOT NULL,
 shared INTEGER NOT NULL CHECK(shared IN (0,1)),
 UNIQUE(task,retry), CHECK((other IS NULL)<>(ship IS NULL)), CHECK(subject<>other)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_opinion ON identity_readings(person,pair,dimension) WHERE shared=1;
CREATE INDEX IF NOT EXISTS match_subject ON identity_readings(subject,shared);
CREATE INDEX IF NOT EXISTS match_other ON identity_readings(other,shared);
CREATE INDEX IF NOT EXISTS match_ship ON identity_readings(ship,shared);
CREATE VIEW IF NOT EXISTS visible_readings AS
 SELECT i.id,i.subject,i.other,i.ship,i.pair,i.dimension,i.verdict,i.reasons,coalesce(p.github,p.alias) AS byline
 FROM identity_readings i JOIN people p ON p.id=i.person
 JOIN coast_visible a ON a.id=i.subject
 WHERE i.shared=1 AND (i.alias_ref IS NULL OR EXISTS(SELECT 1 FROM research_public z WHERE z.id=i.alias_ref))
 AND (i.other IS NULL OR EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=i.other));


DROP VIEW IF EXISTS shared_investigations;
CREATE VIEW shared_investigations AS
 WITH visible AS (
   SELECT n.task,v.id,v.kind FROM coast_visible v JOIN coast_notes n ON n.id=v.id WHERE v.kind!='attempt'
   UNION ALL SELECT task,id,kind FROM research_public
   UNION ALL SELECT i.task,i.id,'identity' FROM identity_readings i JOIN visible_readings z ON z.id=i.id
 )
 SELECT h.handle AS id,q.id AS question,q.place,q.prompt,coalesce(p.github,p.alias) AS byline,
 count(*) AS contributions FROM visible v JOIN coast_tasks t ON t.id=v.task
 JOIN investigation_handles h ON h.run=t.run JOIN runs r ON r.id=h.run
 JOIN people p ON p.id=r.person JOIN coast_questions q ON t.question=q.id
 GROUP BY h.handle,q.id;


-- Only a checked anchor is indexed alongside the public terms.
DROP TRIGGER IF EXISTS research_search_note;
CREATE TRIGGER research_search_note AFTER INSERT ON research_index
BEGIN
 INSERT INTO research_fts(terms,ref,scope)
 SELECT r.terms||' '||coalesce(m.anchor,''),r.ref,r.scope FROM research_terms r
 LEFT JOIN discovery_mentions m ON m.note=r.ref WHERE r.ref=NEW.note;
END;
CREATE INDEX IF NOT EXISTS discovery_duplicate ON coast_notes(dedup);

-- A reading is a dated textual mention, not an identification. No private
-- passage text in this projection. Visibility always follows the source note.
CREATE TABLE IF NOT EXISTS coast_readings(
 note TEXT PRIMARY KEY REFERENCES coast_notes,
 topic TEXT NOT NULL, signal TEXT NOT NULL,
 paragraph INTEGER NOT NULL, context INTEGER, edition TEXT NOT NULL,
 derivative INTEGER NOT NULL CHECK(derivative IN (0,1))
);
CREATE INDEX IF NOT EXISTS readings_topic ON coast_readings(topic);
CREATE TABLE IF NOT EXISTS reading_leases(
 task TEXT PRIMARY KEY REFERENCES coast_tasks, subject TEXT NOT NULL REFERENCES coast_readings,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lease_target ON reading_leases(subject,expires);
CREATE TABLE IF NOT EXISTS reading_budget(
 task TEXT PRIMARY KEY REFERENCES coast_tasks, reads INTEGER NOT NULL
);
CREATE VIEW IF NOT EXISTS reading_sources AS
 SELECT d.*,v.question,v.person,v.seq,v.name,v.craft,v.event_date AS day,v.citation,
  m.anchor,p.fingerprint,p.sequences,s.archive,s.id AS source
 FROM coast_readings d JOIN coast_visible v ON v.id=d.note
 JOIN discovery_mentions m ON m.note=d.note
 JOIN coast_passages p ON p.id=v.passage JOIN coast_sources s ON s.id=p.source;


-- Opt-in belongs to the person who started the expedition. The assignment
-- key cannot enable external checks. Reserve spend before network access.
CREATE TABLE IF NOT EXISTS source_consent(
 run TEXT PRIMARY KEY REFERENCES runs
);
CREATE TABLE IF NOT EXISTS source_checks(
 task TEXT PRIMARY KEY REFERENCES coast_tasks, person TEXT NOT NULL REFERENCES people,
 day INTEGER NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS checks_today ON source_checks(day,person);
