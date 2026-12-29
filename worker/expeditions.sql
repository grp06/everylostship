-- One revocable expedition, with a fresh run for each rotation of methods.
-- Earlier runs retain their original circle, publications, attribution and receipts.
CREATE TABLE IF NOT EXISTS expedition_legs(
  run TEXT PRIMARY KEY REFERENCES runs,
  root TEXT NOT NULL REFERENCES runs,
  leg INTEGER NOT NULL CHECK(leg>=0),
  pace TEXT NOT NULL CHECK(pace IN ('standard','intensive','maximum')),
  reach TEXT NOT NULL CHECK(reach IN ('local','expand','world')),
  renewable INTEGER NOT NULL CHECK(renewable IN (0,1)),
  UNIQUE(root,leg)
);
