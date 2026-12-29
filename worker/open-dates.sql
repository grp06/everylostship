-- A site publication never opts in to redistribution. Bind the decision to
-- the reviewed projection without copying report text or the submitted URL.
CREATE TABLE IF NOT EXISTS open_date_choices (
  receipt TEXT PRIMARY KEY REFERENCES donation_publications(receipt),
  policy TEXT NOT NULL CHECK(policy='CC0-1.0'),
  fact TEXT NOT NULL CHECK(length(fact)=64),
  version INTEGER NOT NULL CHECK(version>0),
  released INTEGER NOT NULL CHECK(released IN (0,1)),
  decided INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS open_date_released ON open_date_choices(receipt) WHERE released=1;
