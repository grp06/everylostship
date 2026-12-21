-- Research DB migration 2. Apply after coast.sql. Separate public index
-- from the private notebook. Its rows contain identifiers, never excerpts.
CREATE TABLE IF NOT EXISTS research_index (
  note TEXT PRIMARY KEY REFERENCES coast_notes,
  seq INTEGER UNIQUE NOT NULL, question TEXT NOT NULL REFERENCES coast_questions,
  bucket TEXT NOT NULL, person TEXT NOT NULL REFERENCES people, method TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS research_scope ON research_index(question,seq DESC);
CREATE INDEX IF NOT EXISTS research_copy ON research_index(question,bucket,seq);
CREATE INDEX IF NOT EXISTS research_person ON research_index(person,question);
CREATE INDEX IF NOT EXISTS research_rhs ON coast_notes(rhs);
CREATE INDEX IF NOT EXISTS research_passage ON coast_notes(passage);
CREATE INDEX IF NOT EXISTS research_document ON coast_passages(source);

-- Avoid silently promoting a previously accepted negative reading on upgrade.
CREATE VIEW IF NOT EXISTS research_candidates AS
SELECT n.id AS note,p.seq,t.question,
 CASE WHEN n.kind='fact' THEN json_array(n.passage,n.event,n.craft) ELSE n.dedup END AS bucket,
 r.person,t.method
FROM coast_publications p JOIN coast_notes n ON n.id=p.note
JOIN coast_tasks t ON t.id=n.task JOIN runs r ON r.id=t.run
WHERE n.state IN ('matched','proposed','comparison','coverage') AND
 (n.kind!='fact' OR n.event='mention' OR (lower(json_extract(n.private_json,'$.excerpt')) NOT LIKE '%never %'
  AND lower(json_extract(n.private_json,'$.excerpt')) NOT LIKE '% not %'
  AND lower(json_extract(n.private_json,'$.excerpt')) NOT LIKE '%newspaper reported%'));

INSERT OR IGNORE INTO research_index SELECT * FROM research_candidates;

CREATE TRIGGER IF NOT EXISTS research_publish AFTER INSERT ON coast_publications
BEGIN
 INSERT INTO research_index SELECT * FROM research_candidates WHERE note=NEW.note;
END;

CREATE TRIGGER IF NOT EXISTS research_remove AFTER DELETE ON coast_publications
BEGIN
 DELETE FROM research_index WHERE note=OLD.note;
END;

DROP VIEW IF EXISTS coast_progress;
DROP VIEW IF EXISTS coast_visible;

-- Index seeks within a question replace the global row_number ranking.
CREATE VIEW IF NOT EXISTS research_first AS
SELECT i.* FROM research_index i WHERE NOT EXISTS (
 SELECT 1 FROM research_index prior WHERE prior.question=i.question AND prior.bucket=i.bucket AND prior.seq<i.seq
);
CREATE VIEW coast_visible AS
SELECT n.id,n.kind,i.question,i.method,i.person,n.state,n.citation,n.origin,n.event,
 n.event_date,n.craft,n.name,n.relation,n.tests,n.lhs,n.rhs,n.gap,n.outcome,n.passage,i.seq,1 AS place_in_group
FROM research_first i JOIN coast_notes n ON n.id=i.note
WHERE n.kind!='link' OR
 (EXISTS(SELECT 1 FROM research_first l WHERE l.note=n.lhs AND l.question=i.question)
  AND EXISTS(SELECT 1 FROM research_first r WHERE r.note=n.rhs));

-- A subject is an observation ID. Two identical names never implicitly denote
-- the same vessel. A claim's object is a passage-grounded mention or another
-- visible observation. Nothing in this table merges the source records.
CREATE TABLE IF NOT EXISTS research_items (
 id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES coast_tasks,
 question TEXT NOT NULL REFERENCES coast_questions, person TEXT NOT NULL REFERENCES people,
 kind TEXT NOT NULL CHECK(kind IN ('claim','review','request')),
 subject TEXT NOT NULL REFERENCES coast_notes, predicate TEXT NOT NULL,
 object TEXT, other TEXT REFERENCES coast_notes, target TEXT REFERENCES research_items,
 passage TEXT REFERENCES coast_passages, citation TEXT, origin TEXT,
 qualification TEXT NOT NULL, basis TEXT NOT NULL, method TEXT,
 retry TEXT NOT NULL, payload_hash TEXT NOT NULL, dedup TEXT NOT NULL,
 private_json TEXT NOT NULL, created INTEGER NOT NULL, shared INTEGER NOT NULL DEFAULT 0,
 UNIQUE(task,retry), CHECK(shared IN (0,1)),
 CHECK((kind='claim' AND passage IS NOT NULL AND object IS NOT NULL) OR
       (kind='review' AND other IS NOT NULL) OR (kind='request' AND method IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS research_topic ON research_items(question,shared,kind,subject,predicate);
CREATE INDEX IF NOT EXISTS research_owner ON research_items(person,created);
CREATE INDEX IF NOT EXISTS research_related ON research_items(target);
CREATE INDEX IF NOT EXISTS research_dedup ON research_items(question,dedup,shared,created,id);
CREATE INDEX IF NOT EXISTS research_text ON research_items(object,shared);

CREATE TABLE IF NOT EXISTS research_assignments (
 task TEXT PRIMARY KEY REFERENCES coast_tasks, request TEXT NOT NULL REFERENCES research_items,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS research_reserved ON research_assignments(request,expires);

-- A public statement only remains readable while both source endpoints
-- are visible. A duplicate cannot add reviews, corroboration or points.
CREATE VIEW IF NOT EXISTS research_public AS
SELECT i.* FROM research_items i
WHERE i.shared=1 AND EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=i.subject AND v.question=i.question)
AND (i.other IS NULL OR EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=i.other AND v.question=i.question))
AND NOT EXISTS (SELECT 1 FROM research_items d WHERE d.question=i.question AND d.dedup=i.dedup
 AND d.shared=1 AND (d.created,d.id)<(i.created,i.id));

-- Progress measures changes in available evidence. Identity verification
-- gates game bonuses only. Unknown authors can still advance research.
CREATE VIEW coast_progress AS
SELECT q.id AS question,
 (SELECT COUNT(*) FROM coast_visible n WHERE n.question=q.id) AS notes,
 (SELECT COUNT(*) FROM coast_visible n WHERE n.question=q.id AND n.state='comparison') AS comparisons,
 (EXISTS(SELECT 1 FROM coast_visible n WHERE n.question=q.id AND n.state='comparison')
 OR EXISTS(SELECT 1 FROM research_public a WHERE a.question=q.id AND a.kind='review'
   AND a.basis='separate_records' AND a.predicate IN ('corroborates','contradicts'))
 OR EXISTS(SELECT 1 FROM research_public a JOIN research_public b ON b.subject=a.subject
   AND b.question=a.question AND b.predicate=a.predicate AND b.person<>a.person
   AND a.origin<>b.origin AND lower(a.object)=lower(b.object)
   WHERE a.question=q.id AND a.kind='claim' AND b.kind='claim'
     AND b.target=a.id AND b.basis='independent')) AS advanced
FROM coast_questions q;


-- Completion is a visible result on the assigned task, never an unchecked
-- "done" flag. Removing its source reopens the request for another attempt.
CREATE VIEW IF NOT EXISTS research_results AS
SELECT w.id AS request, a.id AS answer,a.person,a.question
FROM research_assignments l JOIN research_public w ON w.id=l.request
JOIN research_public a ON a.task=l.task AND a.subject=w.subject AND a.person<>w.person
WHERE a.created<=l.expires AND (
 (w.predicate='verify' AND a.kind='review' AND a.basis='separate_records') OR
 (a.kind='claim' AND a.predicate=w.predicate AND a.origin IS NOT NULL)
);

-- Monotonic event sequence for delivery and audit. No raw text or keys.
CREATE TABLE IF NOT EXISTS research_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL,
 item TEXT NOT NULL, operation TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS research_delta ON research_events(question,seq);
CREATE TRIGGER IF NOT EXISTS research_index_added AFTER INSERT ON research_index
BEGIN
 INSERT INTO research_events(question,item,operation) VALUES(NEW.question,NEW.note,'added');
END;
CREATE TRIGGER IF NOT EXISTS research_index_removed AFTER DELETE ON research_index
BEGIN
 INSERT INTO research_events(question,item,operation) VALUES(OLD.question,OLD.note,'removed');
END;
CREATE TRIGGER IF NOT EXISTS research_item_added AFTER INSERT ON research_items WHEN NEW.shared=1
BEGIN
 INSERT INTO research_events(question,item,operation) VALUES(NEW.question,NEW.id,'added');
END;
CREATE TRIGGER IF NOT EXISTS research_item_changed AFTER UPDATE OF shared ON research_items WHEN NEW.shared<>OLD.shared
BEGIN
 INSERT INTO research_events(question,item,operation)
 VALUES(NEW.question,NEW.id,CASE WHEN NEW.shared=1 THEN 'added' ELSE 'removed' END);
END;


-- Index public vocabulary only. All reads still require live visibility.
CREATE VIRTUAL TABLE IF NOT EXISTS research_fts USING fts5(terms,ref UNINDEXED,scope UNINDEXED);
CREATE VIEW IF NOT EXISTS research_terms AS
SELECT n.id AS ref,i.question AS scope,
 trim(coalesce(n.name,'')||' '||coalesce(n.craft,'')||' '||coalesce(n.event,'')||' '||
 coalesce(n.event_date,'')||' '||coalesce(n.relation,'')||' '||n.gap||' '||i.method||' '||
 coalesce(n.outcome,'')||' '||coalesce(s.archive,'')||' '||p.name) AS terms
FROM research_index i JOIN coast_notes n ON n.id=i.note
JOIN coast_questions q ON q.id=i.question JOIN coast_places p ON p.id=q.place
LEFT JOIN coast_passages h ON h.id=n.passage LEFT JOIN coast_sources s ON s.id=h.source;

CREATE TRIGGER IF NOT EXISTS research_search_note AFTER INSERT ON research_index
BEGIN
 INSERT INTO research_fts(terms,ref,scope) SELECT terms,ref,scope FROM research_terms WHERE ref=NEW.note;
END;
CREATE TRIGGER IF NOT EXISTS research_search_withdraw AFTER DELETE ON research_index
BEGIN
 DELETE FROM research_fts WHERE ref=OLD.note;
END;
CREATE TRIGGER IF NOT EXISTS research_search_entry AFTER INSERT ON research_items WHEN NEW.shared=1
BEGIN
 INSERT INTO research_fts(terms,ref,scope) VALUES(NEW.predicate||' '||coalesce(NEW.object,'')||' '||NEW.qualification,NEW.id,NEW.question);
END;
CREATE TRIGGER IF NOT EXISTS research_search_change AFTER UPDATE OF shared ON research_items WHEN NEW.shared<>OLD.shared
BEGIN
 DELETE FROM research_fts WHERE ref=NEW.id;
 INSERT INTO research_fts(terms,ref,scope) SELECT NEW.predicate||' '||coalesce(NEW.object,'')||' '||NEW.qualification,NEW.id,NEW.question WHERE NEW.shared=1;
END;

-- Initial backfill occurs once. Replaying this migration must preserve results.
CREATE TABLE IF NOT EXISTS research_version(version INTEGER PRIMARY KEY);
INSERT INTO research_fts(terms,ref,scope)
 SELECT terms,ref,scope FROM research_terms WHERE NOT EXISTS(SELECT 1 FROM research_version WHERE version=2);
INSERT OR IGNORE INTO research_version VALUES(2);

