-- Migration 5, writable DB only. One unit = $0.001 of published list price.
CREATE TABLE IF NOT EXISTS sponsor_pool (
 id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 daily INTEGER NOT NULL DEFAULT 0 CHECK(daily>=0),
 ceiling INTEGER NOT NULL DEFAULT 0 CHECK(ceiling>=0),
 spent INTEGER NOT NULL DEFAULT 0 CHECK(spent>=0),
 day INTEGER NOT NULL DEFAULT 0, today INTEGER NOT NULL DEFAULT 0 CHECK(today>=0)
);
INSERT OR IGNORE INTO sponsor_pool(id) VALUES(1);
CREATE TABLE IF NOT EXISTS sponsor_runs (
 run TEXT PRIMARY KEY REFERENCES runs, consent INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sponsor_blocks (
 person TEXT PRIMARY KEY REFERENCES google_accounts(person)
);
-- Reviewers can only reward a live cross-contributor handoff once per recipient and question.
CREATE TABLE IF NOT EXISTS sponsor_awards (
 person TEXT NOT NULL REFERENCES google_accounts(person), question TEXT NOT NULL, via TEXT NOT NULL,
 granted INTEGER NOT NULL DEFAULT (unixepoch()*1000), revoked INTEGER,
 PRIMARY KEY(person,question), UNIQUE(person,via)
);
CREATE TRIGGER IF NOT EXISTS sponsor_review BEFORE INSERT ON sponsor_awards
WHEN NOT EXISTS (SELECT 1 FROM coast_credit WHERE person=NEW.person AND question=NEW.question
 AND via=NEW.via AND reason='handoff')
BEGIN
 SELECT RAISE(ABORT,'Missing eligible handoff');
END;
CREATE TABLE IF NOT EXISTS sponsor_calls (
 id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES google_accounts(person),
 run TEXT NOT NULL REFERENCES sponsor_runs, task TEXT NOT NULL REFERENCES coast_tasks,
 retry TEXT NOT NULL, fingerprint TEXT NOT NULL, created INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('fast','advanced','extract')),
 units INTEGER NOT NULL CHECK(units=CASE WHEN kind='advanced' THEN 5 ELSE 1 END),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','delivered','uncertain')),
 UNIQUE(task,retry), UNIQUE(task,fingerprint)
);
CREATE INDEX IF NOT EXISTS sponsor_week ON sponsor_calls(person,created,kind);
CREATE INDEX IF NOT EXISTS sponsor_trip ON sponsor_calls(run,kind);
CREATE INDEX IF NOT EXISTS sponsor_pending ON sponsor_calls(created) WHERE state='pending';
CREATE INDEX IF NOT EXISTS sponsor_activity ON sponsor_calls(created);
CREATE TRIGGER IF NOT EXISTS sponsor_debit AFTER INSERT ON sponsor_calls
BEGIN
 UPDATE sponsor_pool SET spent=spent+NEW.units,
 today=CASE WHEN day=NEW.created/86400000 THEN today+NEW.units ELSE NEW.units END,
 day=NEW.created/86400000 WHERE id=1;
END;
CREATE TABLE IF NOT EXISTS sponsor_cache (
 id TEXT PRIMARY KEY REFERENCES sponsor_calls, expires INTEGER NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sponsor_expiry ON sponsor_cache(expires);

-- Aggregate only. Do not publish small cohorts or any source excerpts.
CREATE VIEW IF NOT EXISTS sponsor_daily AS
 SELECT date(created/1000,'unixepoch') AS utc_date,kind,
 count(DISTINCT person) AS contributors,count(DISTINCT run) AS expeditions,
 count(*) AS reserved,sum(state='delivered') AS delivered,sum(state='uncertain') AS uncertain,
 sum(state='pending') AS pending,sum(units) AS reserved_milliusd
 FROM sponsor_calls GROUP BY utc_date,kind;
