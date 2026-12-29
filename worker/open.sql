-- Redistribution is never inferred from a public reading, a saved report or a grant.
-- Revision numbers prevent a delayed opt-in from undoing a more recent withdrawal.
CREATE TABLE IF NOT EXISTS open_choices (
 receipt TEXT PRIMARY KEY REFERENCES impact_readings(receipt),
 policy TEXT NOT NULL CHECK(policy='CC0-1.0'),
 version INTEGER NOT NULL CHECK(version>0),
 released INTEGER NOT NULL CHECK(released IN (0,1)),
 decided INTEGER NOT NULL
);
