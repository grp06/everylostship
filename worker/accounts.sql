-- Migration 3. Apply after research.sql. The subject digest never appears in public responses.
CREATE TABLE IF NOT EXISTS google_accounts (
 subject TEXT PRIMARY KEY, person TEXT UNIQUE NOT NULL REFERENCES people
);
CREATE TABLE IF NOT EXISTS login_challenges (
 proof TEXT PRIMARY KEY, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_expiry ON login_challenges(expires);
CREATE TABLE IF NOT EXISTS web_sessions (
 proof TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS web_expiry ON web_sessions(expires);
CREATE TABLE IF NOT EXISTS expedition_scope (
 run TEXT PRIMARY KEY REFERENCES runs, lat REAL NOT NULL CHECK(lat BETWEEN -90 AND 90),
 lon REAL NOT NULL CHECK(lon BETWEEN -180 AND 180), radiusKm INTEGER NOT NULL CHECK(radiusKm BETWEEN 1 AND 250)
);
CREATE VIEW IF NOT EXISTS verified_people AS
 SELECT p.id FROM people p LEFT JOIN google_accounts g ON p.id=g.person
 WHERE p.github_id IS NOT NULL OR g.person IS NOT NULL;

DROP VIEW IF EXISTS coast_credit;
-- A comparison is only a typed difference or overlap in dated records.
-- It cannot confer "identified" or "confirmed" status on any incident.
CREATE VIEW IF NOT EXISTS coast_credit AS
WITH eligible AS (
 SELECT v.*,p.id AS verified FROM coast_visible v LEFT JOIN verified_people p ON p.id=v.person
), pairs AS (
 SELECT x.question,x.id,x.seq,x.person AS author,a.person AS first_person,b.person AS second_person
 FROM eligible x JOIN eligible a ON a.id=x.lhs JOIN eligible b ON b.id=x.rhs
 WHERE x.state='comparison' AND a.verified IS NOT NULL AND b.verified IS NOT NULL
 AND x.verified IS NOT NULL AND a.verified<>b.verified
 AND x.question=a.question AND x.question=b.question
), tested AS (
 SELECT p.question,h.person,p.id,p.seq FROM pairs p
 JOIN eligible x ON x.id=p.id JOIN eligible h ON x.tests=h.id
 WHERE h.state='proposed' AND h.verified IS NOT NULL AND h.person<>p.author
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



-- Public handles are independent of private session, task, person and run IDs.
CREATE TABLE IF NOT EXISTS investigation_handles (
 run TEXT PRIMARY KEY REFERENCES runs, handle TEXT NOT NULL UNIQUE
);
INSERT OR IGNORE INTO investigation_handles(run,handle)
 SELECT run,lower(hex(randomblob(16))) FROM preferences WHERE mode LIKE 'coast-%';
CREATE TRIGGER IF NOT EXISTS investigation_create AFTER INSERT ON preferences WHEN NEW.mode LIKE 'coast-%'
BEGIN
 INSERT INTO investigation_handles VALUES(NEW.run,lower(hex(randomblob(16))));
END;
CREATE VIEW IF NOT EXISTS shared_investigations AS
 WITH visible AS (
   SELECT n.task,v.id,v.kind FROM coast_visible v JOIN coast_notes n ON n.id=v.id WHERE v.kind!='attempt'
   UNION ALL SELECT task,id,kind FROM research_public
 )
 SELECT h.handle AS id,q.id AS question,q.place,q.prompt,coalesce(p.github,p.alias) AS byline,
 count(*) AS contributions FROM visible v JOIN coast_tasks t ON t.id=v.task
 JOIN investigation_handles h ON h.run=t.run JOIN runs r ON r.id=h.run
 JOIN people p ON p.id=r.person JOIN coast_questions q ON t.question=q.id
 GROUP BY h.handle,q.id;

