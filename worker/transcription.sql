-- Apply after schema.sql and accounts.sql. Only this queue pools readings.
-- A null proof marks a withdrawn receipt. Retain its owner and scan to prevent
-- another vote after seeing a comparison. Never store the plaintext bearer.
CREATE TABLE IF NOT EXISTS transcription_runs (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES people(id),
  scan TEXT NOT NULL,
  started INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  proof TEXT,
  reading TEXT,
  summary TEXT,
  CHECK ((reading IS NULL) = (summary IS NULL)),
  CHECK (proof IS NOT NULL OR reading IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS transcription_proof ON transcription_runs(proof) WHERE proof IS NOT NULL;
CREATE INDEX IF NOT EXISTS transcription_history ON transcription_runs(owner,started) WHERE reading IS NULL;
CREATE INDEX IF NOT EXISTS transcription_filed ON transcription_runs(owner,started) WHERE reading IS NOT NULL;
CREATE INDEX IF NOT EXISTS transcription_rate ON transcription_runs(started);
CREATE INDEX IF NOT EXISTS transcription_active ON transcription_runs(expires,scan,owner)
  WHERE proof IS NOT NULL AND reading IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS transcription_vote ON transcription_runs(scan,owner)
  WHERE reading IS NOT NULL;
CREATE INDEX IF NOT EXISTS transcription_withdrawn ON transcription_runs(scan,owner)
  WHERE proof IS NULL;
