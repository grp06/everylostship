-- Short-lived, private handles for one active area assignment. No bearer keys or search strings.
CREATE TABLE IF NOT EXISTS archive_searches(
 id TEXT PRIMARY KEY,
 task TEXT NOT NULL REFERENCES coast_tasks(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL,
 hits TEXT NOT NULL CHECK(json_valid(hits))
);
CREATE INDEX IF NOT EXISTS archive_task ON archive_searches(task);
CREATE INDEX IF NOT EXISTS archive_expiry ON archive_searches(expires);
