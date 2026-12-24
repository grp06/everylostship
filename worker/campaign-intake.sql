-- Migration 13. Coordinate the initial read of a submission across Workers.
-- An abandoned fetch cannot pin an assignment or later publish over its retry.
-- Store only an opaque owner, request digest and short lease. No reader answers.
CREATE TABLE IF NOT EXISTS campaign_intake(
 task TEXT PRIMARY KEY REFERENCES campaign_assignments(task) ON DELETE CASCADE,
 owner TEXT NOT NULL, payload TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS campaign_intake_expiry ON campaign_intake(expires);
