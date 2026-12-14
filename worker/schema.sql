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
CREATE VIEW IF NOT EXISTS readings AS
SELECT w.mission, w.person, w.finished, w.id, w.verdict, w.host, p.github
FROM work w JOIN people p ON p.id=w.person
WHERE p.github_id IS NOT NULL AND w.verdict IN ('supports','challenges');
CREATE VIEW IF NOT EXISTS consensus AS
SELECT mission, MIN(verdict) AS verdict, COUNT(*) AS readers,
       COUNT(DISTINCT host) AS sources, MAX(finished) AS updated,
       CASE WHEN COUNT(DISTINCT verdict)>1 THEN 'Contested'
            WHEN COUNT(*)>=3 AND COUNT(DISTINCT host)>=3 THEN 'Three sources'
            WHEN COUNT(DISTINCT host)>=2 THEN 'Corroborated'
            ELSE 'Awaiting review' END AS status
FROM readings GROUP BY mission;
CREATE VIEW IF NOT EXISTS credits AS
SELECT r.mission,r.person,r.github,r.finished,c.status,r.verdict,
       CASE WHEN ROW_NUMBER() OVER (PARTITION BY r.mission ORDER BY r.finished,r.id)=1 THEN 3 ELSE 1 END AS points
FROM readings r JOIN consensus c ON c.mission=r.mission
WHERE c.status IN ('Corroborated','Three sources');
