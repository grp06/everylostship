-- Additive, independent of the catalog. No user, request or session data.
CREATE TABLE IF NOT EXISTS welcome_totals (
 day TEXT NOT NULL,
 event TEXT NOT NULL,
 total INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(day,event)
) WITHOUT ROWID;
