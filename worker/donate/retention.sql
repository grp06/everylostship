-- Owner access is opt-in at claim time. Keep one submission, never a second copy.
ALTER TABLE donation_runs ADD COLUMN keep_report INTEGER NOT NULL DEFAULT 0
  CHECK (keep_report = 0 OR (keep_report = 1 AND owner IS NOT NULL AND submitted IS NOT NULL));
