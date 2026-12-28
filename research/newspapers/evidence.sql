-- Evidence is outside the footnote tables. One scan and its renditions/OCR
-- remain one witness. No change to a catalog incident, map pin, or task.
CREATE TABLE archive_work(
  code TEXT PRIMARY KEY, title TEXT NOT NULL, host TEXT NOT NULL, issuer TEXT NOT NULL,
  issued TEXT, kind TEXT NOT NULL, url TEXT NOT NULL UNIQUE, viewer TEXT, terms TEXT NOT NULL,
  access TEXT NOT NULL, fingerprint TEXT, shared_id TEXT, shared_edition TEXT,
  family TEXT NOT NULL, CHECK((shared_id IS NULL)=(shared_edition IS NULL)),
  CHECK(fingerprint IS NULL OR length(fingerprint)=64)
) WITHOUT ROWID;
CREATE TABLE pointer(
  key TEXT PRIMARY KEY, work TEXT NOT NULL REFERENCES archive_work, unit TEXT NOT NULL,
  part INTEGER, printed TEXT, url TEXT NOT NULL, state TEXT NOT NULL,
  shared_page TEXT, data TEXT NOT NULL, UNIQUE(work,unit,part),
  CHECK(unit IN ('pdf','ia-leaf','printed','loc','article','section')),
  CHECK(part IS NULL OR part>=0), CHECK(unit='ia-leaf' OR part IS NULL OR part>=1),
  CHECK(state IN ('page-opened','record-opened','metadata-only','ocr-only','scan-read','public-index','catalog-only'))
) WITHOUT ROWID;
-- name/date occurrence in an annual rescue index. Unreviewed occurrences
-- describe a lookup; no inference about final loss, rescue or identity.
CREATE TABLE rescue_index(
  ship INTEGER NOT NULL REFERENCES ship,pointer TEXT NOT NULL REFERENCES pointer,
  down INTEGER NOT NULL CHECK(down BETWEEN 1 AND 9999),
  PRIMARY KEY(ship,pointer,down)
) WITHOUT ROWID;
CREATE TABLE study(
  key TEXT PRIMARY KEY, name TEXT NOT NULL, initial TEXT NOT NULL, last TEXT NOT NULL, scope TEXT NOT NULL,
  caution TEXT NOT NULL, CHECK(initial<=last)
) WITHOUT ROWID;
CREATE TABLE discussion(
  ship INTEGER PRIMARY KEY REFERENCES ship, study TEXT REFERENCES study, state TEXT NOT NULL,
  summary TEXT NOT NULL, question TEXT NOT NULL,
  CHECK(state IN ('conflict','identity','sequence','evidence','namesake','wording','outcome','source-check'))
);
CREATE TABLE finding(
  key TEXT PRIMARY KEY, ship INTEGER NOT NULL REFERENCES discussion,
  pointer TEXT NOT NULL REFERENCES pointer, place_on_page TEXT NOT NULL,
  field TEXT NOT NULL, topic TEXT NOT NULL, relation TEXT NOT NULL, observation TEXT NOT NULL,
  observed TEXT, meaning TEXT,
  CHECK(relation IN ('fits','possible','differs','excluded','context','inconclusive')),
  CHECK((observed IS NULL)=(meaning IS NULL)),
  CHECK(field IN ('date','name','outcome','context','journey','identity','status','group','source','incident','search')),
  CHECK(meaning IS NULL OR meaning IN ('sailing','casualty','service','observed','aftermath','last-contact',
   'report','missing','interval','retrieval','rescue','issue','context','second-grounding','refloated','catalog')),
  UNIQUE(ship,pointer,place_on_page,field)
) WITHOUT ROWID;
-- A research question can travel with a group only where an editor selected
-- the relation. A shared press heading never causes automatic enrollment.
CREATE TABLE study_reading(
  study TEXT NOT NULL REFERENCES study, reading INTEGER NOT NULL REFERENCES reading,
  PRIMARY KEY(study,reading)
) WITHOUT ROWID;
-- A verbatim repeated title is a lead for attribution. Text reuse and common
-- dispatches need investigation in both original publications.
CREATE TABLE parallel_report(
 key TEXT NOT NULL,source INTEGER NOT NULL REFERENCES source, basis TEXT NOT NULL,
 PRIMARY KEY(key,source)
) WITHOUT ROWID;
CREATE INDEX same_work ON pointer(work,unit,part,key);
CREATE INDEX shared_leaf ON pointer(shared_page);
CREATE INDEX rescue_sheet ON rescue_index(pointer,ship);
CREATE INDEX station_tasks ON discussion(study,ship);
CREATE INDEX same_finding ON finding(pointer,ship);
CREATE INDEX findings_by_case ON finding(ship,pointer);
CREATE INDEX statements_by_type ON finding(field,relation,ship);
CREATE INDEX reported_by ON study_reading(reading,study);
CREATE INDEX reprinted ON parallel_report(source,key);

-- Identity across a footnote and a separately read witness, no voter weight.
CREATE TABLE work_origin(
 work TEXT NOT NULL REFERENCES archive_work, source INTEGER NOT NULL REFERENCES source,
 basis TEXT NOT NULL, PRIMARY KEY(work,source)
) WITHOUT ROWID;
CREATE INDEX same_origin ON work_origin(source,work);
CREATE TABLE report_subject(
 ship INTEGER NOT NULL REFERENCES ship, report TEXT NOT NULL, PRIMARY KEY(ship,report)
) WITHOUT ROWID;
CREATE INDEX same_subject ON report_subject(report,ship);
-- Dedicated labels for temporal pitfalls, keyed to the row or issue, never to a location.
CREATE TABLE check_date(
 issued INTEGER NOT NULL REFERENCES issue, basis TEXT NOT NULL,
 details TEXT NOT NULL, PRIMARY KEY(issued,basis)
) WITHOUT ROWID;
