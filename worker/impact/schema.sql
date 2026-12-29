-- One structured observation per guest grant. The source, scope, and comparison
-- are server decisions. No extra free text, credentials or attribution.
CREATE TABLE IF NOT EXISTS impact_readings (
  receipt TEXT PRIMARY KEY REFERENCES donation_runs(id),
  slug TEXT NOT NULL,
  source TEXT NOT NULL,
  method TEXT NOT NULL CHECK(method IN ('torpedo','gunfire','mine','bomb','scuttled')),
  day TEXT,
  version TEXT NOT NULL,
  matched INTEGER NOT NULL CHECK(matched IN (0,1)),
  shared INTEGER NOT NULL CHECK(shared IN (0,1)),
  tokens INTEGER CHECK(tokens BETWEEN 1 AND 10000000),
  filed INTEGER NOT NULL,
  hidden INTEGER,
  reason TEXT CHECK(reason IN ('withdrawn','removed')),
  CHECK((hidden IS NULL) = (reason IS NULL))
);
CREATE INDEX IF NOT EXISTS impact_ship ON impact_readings(slug,source,filed) WHERE shared=1 AND matched=1;
CREATE UNIQUE INDEX IF NOT EXISTS impact_active ON impact_readings(slug,source,version)
  WHERE shared=1 AND matched=1 AND hidden IS NULL;
-- A newer edition can reissue a source without inheriting its earlier support.
-- An ordinary dismissal must revoke the public projection immediately.
CREATE TRIGGER IF NOT EXISTS impact_dismiss AFTER UPDATE OF reviewed ON donation_runs
WHEN NEW.reviewed='dismiss'
BEGIN
  UPDATE impact_readings SET hidden=max(filed,unixepoch()*1000),reason='removed'
  WHERE receipt=NEW.id AND hidden IS NULL AND shared=1 AND matched=1;
END;
