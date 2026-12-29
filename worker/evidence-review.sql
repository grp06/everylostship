-- Per-note private decisions. Unmarked historical notes start in the inbox.
CREATE TABLE IF NOT EXISTS evidence_review(
 note TEXT PRIMARY KEY REFERENCES coast_notes(id) ON DELETE CASCADE,
 decision TEXT NOT NULL CHECK(decision IN ('saved','dismissed'))
);
-- Explicit, owner-requested rechecks. No private text is copied here.
CREATE TABLE IF NOT EXISTS evidence_recheck(
 run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
 note TEXT NOT NULL REFERENCES coast_notes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS evidence_recheck_note ON evidence_recheck(note);
