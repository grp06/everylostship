-- Staging control plane. All content remains in the existing research tables.
CREATE TABLE IF NOT EXISTS ops_roles (
 proof TEXT PRIMARY KEY REFERENCES web_sessions ON DELETE CASCADE,
 role TEXT NOT NULL CHECK(role IN ('operator','reader')), policy TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ops_suspended(person TEXT PRIMARY KEY REFERENCES people);
CREATE TABLE IF NOT EXISTS ops_holds(kind TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(kind,target));
CREATE TABLE IF NOT EXISTS ops_audit (
 seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
 kind TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ops_limits(
 id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL CHECK(paused IN (0,1)),
 daily INTEGER NOT NULL CHECK(daily BETWEEN 0 AND 10000)
);
INSERT OR IGNORE INTO ops_limits VALUES(1,0,0);
CREATE TABLE IF NOT EXISTS ops_metrics (
 hour INTEGER, route TEXT, status INTEGER, bucket INTEGER,
 hits INTEGER, elapsed INTEGER, cached INTEGER, reads INTEGER, writes INTEGER,
 PRIMARY KEY(hour,route,status,bucket)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ops_runs_started ON runs(started);
CREATE TRIGGER IF NOT EXISTS ops_block_runs BEFORE INSERT ON runs
WHEN EXISTS(SELECT 1 FROM ops_suspended WHERE person=new.person)
BEGIN SELECT RAISE(ABORT,'Account suspended'); END;
CREATE TRIGGER IF NOT EXISTS ops_block_auth BEFORE INSERT ON web_sessions
WHEN EXISTS(SELECT 1 FROM ops_suspended WHERE person=new.person)
BEGIN SELECT RAISE(ABORT,'Account suspended'); END;
CREATE TRIGGER IF NOT EXISTS ops_block_note BEFORE INSERT ON coast_publications
WHEN EXISTS(SELECT 1 FROM ops_holds WHERE kind='note' AND target=new.note)
BEGIN SELECT RAISE(ABORT,'Publication held'); END;
CREATE TRIGGER IF NOT EXISTS ops_block_item BEFORE UPDATE OF shared ON research_items
WHEN new.shared=1 AND EXISTS(SELECT 1 FROM ops_holds WHERE kind='item' AND target=new.id)
BEGIN SELECT RAISE(ABORT,'Publication held'); END;
CREATE TRIGGER IF NOT EXISTS ops_block_reading BEFORE UPDATE OF shared ON identity_readings
WHEN new.shared=1 AND EXISTS(SELECT 1 FROM ops_holds WHERE kind='reading' AND target=new.id)
BEGIN SELECT RAISE(ABORT,'Publication held'); END;
CREATE TRIGGER IF NOT EXISTS ops_block_evidence BEFORE UPDATE OF withdrawn ON evidence
WHEN new.withdrawn=0 AND EXISTS(SELECT 1 FROM ops_holds WHERE kind='evidence' AND target=new.id)
BEGIN SELECT RAISE(ABORT,'Publication held'); END;
CREATE VIEW IF NOT EXISTS ops_public AS
 SELECT 'note' kind,v.id,v.person,n.created,coalesce(v.name,v.event,v.relation,v.outcome,v.kind) summary,v.citation source
 FROM coast_visible v JOIN coast_notes n ON n.id=v.id
 UNION ALL SELECT 'item',id,person,created,predicate||' / '||coalesce(object,qualification,kind),citation FROM research_public
 UNION ALL SELECT 'reading',v.id,i.person,i.created,v.dimension||' / '||v.verdict,NULL FROM visible_readings v JOIN identity_readings i ON i.id=v.id
 UNION ALL SELECT 'evidence',id,person,finished,coalesce(val,field,ship),record FROM notebook;
