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
-- A publication may answer multiple questions. The notebook handles duplicates.
DROP INDEX IF EXISTS one_source;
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
-- The public claim comes from the approved short value. The private sequence
-- fingerprints are only used to rule out overlap between two passages.
CREATE TABLE IF NOT EXISTS claim_details (
 id TEXT PRIMARY KEY REFERENCES evidence ON DELETE CASCADE,
 claim_type TEXT NOT NULL, claim_value TEXT NOT NULL,
 is_main INTEGER NOT NULL, origin TEXT, sequences TEXT NOT NULL, citation TEXT
);
DROP VIEW IF EXISTS progress;
DROP VIEW IF EXISTS claim_progress;
DROP VIEW IF EXISTS notebook;
CREATE VIEW notebook AS
WITH qualified AS (
 SELECT w.rowid AS rowid_key,w.id,w.person,w.role,w.finished,w.verdict,w.mission,p.github,p.alias,p.github_id,
        e.ship,e.anchor,e.field,e.val,e.value_key,e.gap,e.archive,e.record AS publication,COALESCE(c.citation,e.record) AS record,e.starter,
        CASE WHEN e.predecessor IS NOT NULL AND EXISTS (
          SELECT 1 FROM evidence prior JOIN work pw ON pw.id=prior.id JOIN preferences pp ON pp.run=pw.run
          WHERE prior.id=e.predecessor AND prior.ship=e.ship AND prior.state='text matched'
            AND prior.withdrawn=0 AND pp.share=1
        ) THEN e.predecessor END AS predecessor,
        COALESCE(c.claim_type,'unclassified') AS claim_type,COALESCE(c.claim_value,e.value_key) AS claim_value,
        COALESCE(c.is_main,0) AS is_main,c.origin,
        ROW_NUMBER() OVER(PARTITION BY e.ship,e.fingerprint ORDER BY w.finished,w.rowid) AS copy_number
 FROM evidence e JOIN work w ON w.id=e.id JOIN people p ON p.id=w.person
 JOIN preferences pr ON pr.run=w.run LEFT JOIN claim_details c ON c.id=e.id
 WHERE e.state='text matched' AND w.finished IS NOT NULL AND pr.share=1 AND e.withdrawn=0
   AND (e.ship NOT LIKE 'p:%' OR EXISTS (
     SELECT 1 FROM evidence base JOIN submission s ON s.id=base.id
     JOIN work bw ON bw.id=base.id JOIN preferences bp ON bp.run=bw.run
     WHERE base.ship=e.ship AND s.kind='new' AND base.state='text matched'
       AND base.withdrawn=0 AND bp.share=1 AND bw.finished IS NOT NULL
   ))
), distinct_passages AS (
 SELECT *, ROW_NUMBER() OVER(PARTITION BY ship,publication,claim_type,claim_value ORDER BY finished,rowid_key) AS record_number
 FROM qualified WHERE copy_number=1
), unique_clues AS (
 SELECT *, ROW_NUMBER() OVER(PARTITION BY ship,COALESCE(origin,archive),claim_type,claim_value
           ORDER BY starter,finished,rowid_key) AS edition
 FROM distinct_passages WHERE record_number=1
)
SELECT *, CASE WHEN starter=0 AND edition=1
 AND ROW_NUMBER() OVER(PARTITION BY ship,person ORDER BY starter,edition=1 DESC,is_main DESC,finished,rowid_key)=1
 THEN CASE WHEN is_main=1 THEN 2 ELSE 1 END ELSE 0 END AS points
FROM unique_clues;

-- Only comparable, single-valued facts can disagree automatically. Challenges
-- address their target or own claim. Aliases can coexist, as can reports
-- about different events in one casualty. Unknown origin cannot corroborate.
CREATE VIEW claim_progress AS
-- Each window includes ship in its partition, letting SQLite restrict a
-- case lookup to the corresponding rows of evidence_ship before comparing.
WITH readings AS (
 SELECT *, GROUP_CONCAT(predecessor,',') FILTER (WHERE verdict='challenges') OVER(PARTITION BY ship) AS challenged_ids
 FROM notebook
), members AS (
 SELECT ship,claim_type,claim_value,id AS first_id,ROW_NUMBER() OVER claim AS position,
        MAX(is_main) OVER claim AS is_main, COUNT(*) OVER claim AS readings,
        json_group_array(origin) OVER claim AS series,json_group_array(person) OVER claim AS people,
        MAX(verdict='challenges' OR instr(','||COALESCE(challenged_ids,'')||',',','||id||',')>0) OVER claim AS challenged,
        json_group_array(id) FILTER (WHERE origin IS NOT NULL AND starter=0) OVER claim AS eligible
 FROM readings
 WINDOW claim AS (PARTITION BY ship,claim_type,claim_value ORDER BY starter,finished,rowid_key
                  ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
), totals AS (
 SELECT *,COUNT(*) OVER(PARTITION BY ship,claim_type) AS alternatives,
        (SELECT COUNT(DISTINCT value) FROM json_each(series)) AS origins,
        (SELECT COUNT(DISTINCT value) FROM json_each(people)) AS contributors
 FROM members WHERE position=1
), compared AS (
 SELECT *,CASE
   WHEN challenged OR (alternatives>1 AND claim_type NOT IN ('alias','unclassified','tons','length'))
     THEN 'disputed' ELSE 'candidate' END AS initial
 FROM totals
), checked AS (
 SELECT *,CASE WHEN initial='candidate' AND origins>1 AND contributors>1 AND claim_type!='unclassified' THEN (
   SELECT b.id FROM json_each(eligible) second
   JOIN work b ON b.id=second.value JOIN claim_details y ON y.id=b.id
   JOIN json_each(eligible) first
   JOIN work a ON a.id=first.value JOIN claim_details x ON x.id=a.id
   WHERE b.role='blind' AND a.person<>b.person AND x.origin<>y.origin AND (a.finished,a.rowid)<(b.finished,b.rowid)
     -- A concurrent run may have shown this reader the notebook between
     -- assignment and submission. Include stopped runs and manual readings.
     AND NOT EXISTS (
       SELECT 1 FROM work exposed WHERE exposed.person=b.person AND exposed.role!='blind'
         AND exposed.assigned<=b.finished AND substr(exposed.mission,1,length(ship)+1)=ship||':'
     )
     AND NOT EXISTS (SELECT value FROM json_each(x.sequences) INTERSECT SELECT value FROM json_each(y.sequences))
   ORDER BY b.finished,b.rowid LIMIT 1
 ) END AS blind_id FROM compared
)
SELECT ship,claim_type,claim_value,is_main,readings,origins,contributors,first_id,blind_id,
       CASE WHEN blind_id IS NOT NULL THEN 'corroborated' ELSE initial END AS status
FROM checked;

-- Supporting facts have individual statuses, but only evidence answering the
-- question can promote a page. A conflict on a supporting detail stays local.
CREATE VIEW progress AS
SELECT DISTINCT ship,CASE WHEN MAX(is_main AND status='disputed') OVER subject THEN 'disputed'
                 WHEN MAX(is_main AND status='corroborated') OVER subject THEN 'corroborated'
                 ELSE 'candidate' END AS status
FROM claim_progress WHERE ship NOT LIKE 'p:%' WINDOW subject AS (PARTITION BY ship);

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

-- Explicitly shared search methods use a closed vocabulary.
CREATE TABLE IF NOT EXISTS attempts (
 id TEXT PRIMARY KEY REFERENCES evidence(id) ON DELETE CASCADE,
 attempted TEXT NOT NULL
);
