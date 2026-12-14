PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS people (
 id TEXT PRIMARY KEY, secret TEXT UNIQUE NOT NULL, alias TEXT NOT NULL,
 github TEXT, github_id INTEGER UNIQUE, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
 id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, person TEXT NOT NULL REFERENCES people,
 area TEXT NOT NULL, ship TEXT NOT NULL, started INTEGER NOT NULL, expires INTEGER NOT NULL,
 allowance INTEGER NOT NULL, stopped INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS runs_person ON runs(person, started);
CREATE TABLE IF NOT EXISTS work (
 id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs, person TEXT NOT NULL REFERENCES people,
 mission TEXT NOT NULL, role TEXT NOT NULL, assigned INTEGER NOT NULL,
 finished INTEGER, verdict TEXT, url TEXT, host TEXT, source_hash TEXT,
 page TEXT, excerpt TEXT, reasoning TEXT, caveat TEXT,
 UNIQUE(run,mission)
);
CREATE INDEX IF NOT EXISTS work_person ON work(person,mission);
CREATE INDEX IF NOT EXISTS work_question ON work(mission,finished);
CREATE UNIQUE INDEX IF NOT EXISTS one_reading ON work(person,mission) WHERE verdict IN ('supports','challenges');
CREATE UNIQUE INDEX IF NOT EXISTS one_source ON work(mission,source_hash) WHERE source_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS current_task ON work(run) WHERE finished IS NULL;

-- A run can publish only when the owner explicitly enables it.
CREATE TABLE IF NOT EXISTS preferences (
 run TEXT PRIMARY KEY REFERENCES runs ON DELETE CASCADE,
 share INTEGER NOT NULL, mode TEXT NOT NULL, target TEXT
);
CREATE TABLE IF NOT EXISTS evidence (
 id TEXT PRIMARY KEY REFERENCES work ON DELETE CASCADE,
 ship TEXT NOT NULL, anchor TEXT, field TEXT, val TEXT, value_key TEXT, gap TEXT,
 record TEXT, archive TEXT, state TEXT NOT NULL, fingerprint TEXT,
 predecessor TEXT, starter INTEGER NOT NULL DEFAULT 0, withdrawn INTEGER DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS evidence_ship ON evidence(ship,state);
CREATE INDEX IF NOT EXISTS evidence_text ON evidence(fingerprint);
-- Rebuild the public projection, preserving past readings and paper trails.
-- Only checked values can be public. Private explanations never enter this view.
DROP VIEW IF EXISTS progress;
DROP VIEW IF EXISTS notebook;
CREATE VIEW notebook AS
WITH qualified AS (
 SELECT w.rowid AS rowid_key,w.id,w.person,w.role,w.finished,w.verdict,w.mission,p.github,p.alias,p.github_id,
        e.ship,e.anchor,e.field,e.val,e.value_key,e.gap,e.archive,e.record,e.predecessor,e.starter,
        ROW_NUMBER() OVER(PARTITION BY e.ship,e.fingerprint ORDER BY w.finished,w.rowid) AS copy_number,
        ROW_NUMBER() OVER(PARTITION BY e.ship,e.record ORDER BY w.finished,w.rowid) AS record_number
 FROM evidence e JOIN work w ON w.id=e.id JOIN people p ON p.id=w.person
 JOIN preferences pr ON pr.run=w.run
 WHERE e.state='text matched' AND w.finished IS NOT NULL AND pr.share=1 AND e.withdrawn=0
), unique_clues AS (
 SELECT *,
           ROW_NUMBER() OVER(PARTITION BY ship,archive,field,value_key ORDER BY starter,finished,rowid_key) AS edition
 FROM qualified WHERE copy_number=1 AND record_number=1
)
SELECT *, CASE WHEN starter=0 AND edition=1
 AND ROW_NUMBER() OVER(PARTITION BY ship,person ORDER BY starter,edition=1 DESC,field='answer' DESC,finished,rowid_key)=1
 THEN CASE WHEN field='answer' THEN 2 ELSE 1 END ELSE 0 END AS points
FROM unique_clues;

-- Recompute on every read so new challenges and withdrawals take effect
-- immediately. Different archive labels do not prove independent authorship.
CREATE VIEW progress AS
WITH answers AS (
  SELECT * FROM notebook WHERE ship LIKE 'w:%' AND field='answer'
)
SELECT a.ship, CASE
 WHEN COUNT(DISTINCT a.value_key)>1 OR MAX(a.verdict='challenges')=1 OR EXISTS (
   SELECT 1 FROM notebook n WHERE n.ship=a.ship AND n.verdict='challenges'
 ) THEN 'disputed'
 WHEN MAX(EXISTS (
   SELECT 1 FROM answers b WHERE b.ship=a.ship AND b.value_key=a.value_key
    AND b.role='blind' AND b.person<>a.person AND b.archive<>a.archive
    AND b.finished>=a.finished AND b.starter=0 AND a.starter=0
 )) THEN 'corroborated'
 ELSE 'candidate' END AS status
FROM answers a GROUP BY a.ship;

-- Save brief metadata alongside the original receipt, never in the mutable catalog.
-- Manual submissions get a closed run. Their deterministic IDs prevent duplicate writes.
CREATE TABLE IF NOT EXISTS submission (
  id TEXT PRIMARY KEY REFERENCES work ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  year INTEGER,
  region TEXT NOT NULL,
  linked TEXT,
  payload_hash TEXT
);
CREATE INDEX IF NOT EXISTS submission_kind ON submission(kind,year);
-- Only build a provisional page while public evidence for the proposal remains.
CREATE VIEW IF NOT EXISTS proposals AS
WITH ranked AS (
  SELECT n.ship,substr(n.ship,3) AS id,s.name,s.year,s.region,n.id AS receipt,
         n.finished,n.github,n.alias,
         ROW_NUMBER() OVER(PARTITION BY n.ship ORDER BY n.finished,n.rowid_key) AS rn
  FROM submission s JOIN notebook n ON n.id=s.id
  WHERE s.kind='new' AND n.ship LIKE 'p:%'
)
SELECT id,ship,name,year,region,receipt,finished,github,alias FROM ranked WHERE rn=1;
