-- Additive research DB migration. Apply after schema.sql, never to CATALOG.
CREATE TABLE IF NOT EXISTS coast_places (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, parent TEXT REFERENCES coast_places,
  aliases TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(aliases))
);
INSERT OR IGNORE INTO coast_places(id,name,parent,aliases) VALUES
 ('fl','Florida',NULL,'["FL"]'),
 ('brevard','Brevard County','fl','["Brevard"]'),
 ('cocoa-beach','Cocoa Beach','brevard','["Cocoa Beach, FL","Cocoa Beach, Florida"]'),
 ('cocoa','Cocoa','brevard','["Cocoa, Florida"]');
INSERT OR IGNORE INTO coast_places(id,name,parent,aliases) VALUES
 ('port-canaveral','Port Canaveral','brevard','[]'),
 ('avon-by-the-sea','Avon-by-the-Sea','brevard','[]');

CREATE TABLE IF NOT EXISTS coast_questions (
  id TEXT PRIMARY KEY, place TEXT NOT NULL REFERENCES coast_places, prompt TEXT NOT NULL,
  first_year INTEGER NOT NULL, last_year INTEGER NOT NULL CHECK(last_year>=first_year),
  focus_month TEXT, focus_craft TEXT
);
INSERT OR IGNORE INTO coast_questions VALUES
 ('cb-barge','cocoa-beach','What happened to the barge reported aground at Cocoa Beach in October 2012?',2012,2012,'2012-10','barge'),
 ('cb-history','cocoa-beach','Which maritime incidents were reported at Cocoa Beach before 1950?',1800,1949,NULL,NULL),
 ('pc-history','port-canaveral','Which groundings were reported at Port Canaveral?',1950,2025,NULL,NULL),
 ('av-history','avon-by-the-sea','Which maritime incidents were reported at Avon-by-the-Sea?',1900,2025,NULL,NULL);
INSERT OR IGNORE INTO coast_questions VALUES
 ('cocoa-history','cocoa','Which maritime incidents were reported in Cocoa, Florida?',1800,2025,NULL,NULL),
 ('cb-modern','cocoa-beach','Which maritime incidents were reported at Cocoa Beach from 1950 through 2011?',1950,2011,NULL,NULL),
 ('cb-recent','cocoa-beach','What happened to vessels reported in trouble at Cocoa Beach since 2013?',2013,2026,NULL,NULL);

CREATE TABLE IF NOT EXISTS coast_tasks (
  id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs,
  question TEXT NOT NULL REFERENCES coast_questions, method TEXT NOT NULL,
  started INTEGER NOT NULL, finished INTEGER, outcome TEXT, gap TEXT, report_hash TEXT,
  UNIQUE(run,method)
);
CREATE UNIQUE INDEX IF NOT EXISTS coast_active ON coast_tasks(run) WHERE finished IS NULL;
CREATE INDEX IF NOT EXISTS coast_lane ON coast_tasks(question,method,finished);
CREATE TABLE IF NOT EXISTS coast_sources (
  id TEXT PRIMARY KEY, record TEXT UNIQUE NOT NULL, archive TEXT
);
CREATE TABLE IF NOT EXISTS coast_passages (
  id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES coast_sources,
  fingerprint TEXT NOT NULL, sequences TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS coast_notes (
  id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES coast_tasks, retry TEXT NOT NULL,
  payload_hash TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('fact','link','attempt')),
  -- A fact is one reported event. Names are optional and never vessel IDs.
  passage TEXT REFERENCES coast_passages, citation TEXT, origin TEXT,
  event TEXT, event_date TEXT, craft TEXT, name TEXT,
  relation TEXT, tests TEXT REFERENCES coast_notes, lhs TEXT REFERENCES coast_notes, rhs TEXT REFERENCES coast_notes,
  gap TEXT NOT NULL, outcome TEXT, dedup TEXT NOT NULL,
  private_json TEXT NOT NULL,
  UNIQUE(task,retry),
  CHECK((kind='link' AND lhs IS NOT NULL AND rhs IS NOT NULL AND lhs<>rhs)
     OR (kind<>'link' AND lhs IS NULL AND rhs IS NULL)),
  CHECK((kind='fact')=(passage IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS coast_dependencies ON coast_notes(lhs,rhs);
CREATE TABLE IF NOT EXISTS coast_publications (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT UNIQUE NOT NULL REFERENCES coast_notes
);
-- Only the first *published* copy participates. Private saves cannot reserve a claim.
CREATE VIEW IF NOT EXISTS coast_visible AS
WITH ranked AS (
 SELECT n.id,n.kind,t.question,t.method,r.person,n.state,n.citation,n.origin,n.event,
 n.event_date,n.craft,n.name,n.relation,n.tests,n.lhs,n.rhs,n.gap,n.outcome,n.passage,
 p.seq,ROW_NUMBER() OVER(PARTITION BY t.question,n.dedup ORDER BY p.seq) AS place_in_group
 FROM coast_publications p JOIN coast_notes n ON n.id=p.note
 JOIN coast_tasks t ON t.id=n.task JOIN runs r ON r.id=t.run
 WHERE n.state IN ('matched','proposed','comparison','coverage')
), firsts AS (SELECT * FROM ranked WHERE place_in_group=1)
SELECT f.* FROM firsts f WHERE f.kind<>'link' OR
 (EXISTS(SELECT 1 FROM firsts a WHERE a.id=f.lhs AND a.question=f.question AND a.kind='fact')
  AND EXISTS(SELECT 1 FROM firsts b WHERE b.id=f.rhs AND b.kind='fact'));

-- A comparison is only a typed difference or overlap in dated records.
-- It cannot confer "identified" or "confirmed" status on any incident.
CREATE VIEW IF NOT EXISTS coast_credit AS
WITH eligible AS (
 SELECT v.*,p.github_id FROM coast_visible v JOIN people p ON p.id=v.person
), pairs AS (
 SELECT x.question,x.id,x.seq,x.person AS author,a.person AS first_person,b.person AS second_person
 FROM eligible x JOIN eligible a ON a.id=x.lhs JOIN eligible b ON b.id=x.rhs
 WHERE x.state='comparison' AND a.github_id IS NOT NULL AND b.github_id IS NOT NULL
 AND x.github_id IS NOT NULL AND a.github_id<>b.github_id
 AND x.question=a.question AND x.question=b.question
), tested AS (
 SELECT p.question,h.person,p.id,p.seq FROM pairs p
 JOIN eligible x ON x.id=p.id JOIN eligible h ON x.tests=h.id
 WHERE h.state='proposed' AND h.github_id IS NOT NULL AND h.person<>p.author
 AND h.question=p.question
), awards AS (
 SELECT question,person,id,seq,'evidence' AS reason,1 AS points FROM eligible
 WHERE (state='matched' AND origin IS NOT NULL) OR state='comparison'
 UNION ALL SELECT question,person,id,seq,'evidence',1 FROM tested
 UNION ALL SELECT question,person,id,seq,'handoff',2 FROM tested
 UNION ALL SELECT p.question,beneficiary.value,p.id,p.seq,'handoff',2
 FROM pairs p,json_each(json_array(p.author,p.first_person,p.second_person)) beneficiary
), numbered AS (
 SELECT *,ROW_NUMBER() OVER(PARTITION BY question,person,reason ORDER BY seq) AS priority FROM awards
)
SELECT question,person,id AS via,reason,points FROM numbered WHERE priority=1;


-- Group progress by the question, regardless of the number of attempts or readers.
CREATE VIEW IF NOT EXISTS coast_progress AS
SELECT q.id AS question,COUNT(v.id) AS notes,
 COUNT(CASE WHEN v.state='comparison' THEN 1 END) AS comparisons,
 EXISTS(SELECT 1 FROM coast_credit c WHERE c.question=q.id AND c.reason='handoff') AS advanced
FROM coast_questions q LEFT JOIN coast_visible v ON q.id=v.question GROUP BY q.id;
