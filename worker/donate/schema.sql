-- Guest work is quarantined from the campaign, public evidence and points.
CREATE TABLE IF NOT EXISTS donation_runs (
  id TEXT PRIMARY KEY,
  proof TEXT NOT NULL UNIQUE,
  task TEXT NOT NULL,
  started INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  submitted INTEGER,
  outcome TEXT CHECK(outcome IN ('lead','unresolved')),
  url TEXT, locator TEXT, summary TEXT,
  claim_hash TEXT UNIQUE, claim_until INTEGER,
  reviewed TEXT CHECK(reviewed IN ('retain','dismiss')),
  owner TEXT REFERENCES people(id), claimed INTEGER,
  CHECK ((submitted IS NULL) = (outcome IS NULL))
);
CREATE INDEX IF NOT EXISTS donation_started ON donation_runs(started);
CREATE INDEX IF NOT EXISTS donation_task ON donation_runs(task, started);
CREATE INDEX IF NOT EXISTS donation_owner ON donation_runs(owner, submitted);
CREATE TABLE IF NOT EXISTS donation_events (
  day TEXT NOT NULL, event TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(day,event)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS donation_pending ON donation_runs(submitted,id)
  WHERE reviewed IS NULL AND submitted IS NOT NULL;
