-- One explicit site-display decision per saved report. No prose or private URL.
CREATE TABLE IF NOT EXISTS donation_publications (
  receipt TEXT PRIMARY KEY REFERENCES donation_runs(id),
  slug TEXT NOT NULL,
  predicate TEXT NOT NULL CHECK(predicate IN ('sinking','grounding','collision','fire','abandonment')),
  day TEXT NOT NULL CHECK(length(day)=10 AND date(day) IS day),
  source TEXT NOT NULL,
  family TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  overlap TEXT NOT NULL CHECK(json_valid(overlap)),
  published INTEGER NOT NULL,
  withdrawn INTEGER
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS donation_public_ship ON donation_publications(slug,predicate)
  WHERE withdrawn IS NULL;

-- The same live set gates deduplication, account status and public display.
CREATE VIEW IF NOT EXISTS donation_active AS
  SELECT p.*,r.owner FROM donation_publications p JOIN donation_runs r ON r.id=p.receipt
  WHERE p.withdrawn IS NULL AND r.keep_report=1 AND r.owner IS NOT NULL
    AND r.outcome='lead' AND r.reviewed IS NOT 'dismiss';
