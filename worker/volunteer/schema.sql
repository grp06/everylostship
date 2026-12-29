-- The browser holds the only copy of its random token. This table has no
-- account, expedition or award references. An erased answer leaves a
-- tombstone so a delayed retry cannot put the answer back after withdrawal.
CREATE TABLE IF NOT EXISTS volunteer_readings (
  task TEXT NOT NULL,
  reader TEXT NOT NULL CHECK (length(reader)=64),
  answer TEXT,
  created INTEGER NOT NULL,
  withdrawn INTEGER,
  PRIMARY KEY (task,reader),
  CHECK ((withdrawn IS NULL AND answer IS NOT NULL AND length(answer) BETWEEN 1 AND 64)
      OR (withdrawn IS NOT NULL AND answer IS NULL))
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS volunteer_history ON volunteer_readings(reader,created DESC,task);
CREATE INDEX IF NOT EXISTS volunteer_counts ON volunteer_readings(task,answer) WHERE answer IS NOT NULL;

-- Only reopening is permitted. Attach the old round to its audit record
-- atomically, without copying any answer or preventing later erasure.
CREATE TABLE IF NOT EXISTS volunteer_reopens (
  task TEXT NOT NULL,
  revision INTEGER NOT NULL,
  actor TEXT NOT NULL CHECK (length(actor)=32),
  at INTEGER NOT NULL,
  PRIMARY KEY(task,revision)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS volunteer_archive (
  task TEXT NOT NULL,
  reader TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(task,reader),
  FOREIGN KEY(task,reader) REFERENCES volunteer_readings(task,reader),
  FOREIGN KEY(task,revision) REFERENCES volunteer_reopens(task,revision)
) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS volunteer_archive_round AFTER INSERT ON volunteer_reopens
BEGIN
  INSERT INTO volunteer_archive(task,reader,revision)
  SELECT task,reader,new.revision FROM volunteer_readings WHERE task=new.task
  ON CONFLICT(task,reader) DO NOTHING;
END;
