-- Offline historical bibliography snapshot. This is a separate database.
-- No user, session, assignment, contribution, score, or location information.
CREATE TABLE release(k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE list_page(
  id INTEGER PRIMARY KEY, document TEXT UNIQUE NOT NULL, app_edition TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL UNIQUE, digest TEXT NOT NULL, same_version INTEGER NOT NULL,
  missed TEXT NOT NULL, skipped TEXT NOT NULL
);
-- The application slug and opportunity key travel across editions. No external row numbers.
CREATE TABLE ship(
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sort_name TEXT NOT NULL,
  incident TEXT, year INTEGER, catalog TEXT NOT NULL, task TEXT UNIQUE, tier TEXT, question TEXT
);
CREATE TABLE entry(
  ship INTEGER PRIMARY KEY REFERENCES ship, list INTEGER NOT NULL REFERENCES list_page,
  row_name TEXT NOT NULL, row_date TEXT NOT NULL, table_no INTEGER NOT NULL, row_no INTEGER NOT NULL,
  caption TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('exact','marked-name')),
  UNIQUE(list,table_no,row_no), CHECK(table_no>0 AND row_no>0)
);
CREATE TABLE note(
  id INTEGER PRIMARY KEY, list INTEGER NOT NULL REFERENCES list_page, anchor TEXT NOT NULL,
  items INTEGER NOT NULL, UNIQUE(list,anchor), CHECK(items>=0)
);
CREATE TABLE reference(
  ship INTEGER NOT NULL REFERENCES entry, note INTEGER NOT NULL REFERENCES note,
  scope TEXT NOT NULL, occurrences INTEGER NOT NULL CHECK(occurrences>0),
  PRIMARY KEY(ship,note)
) WITHOUT ROWID;
-- A publication label only. Same name can describe different regional newspapers.
CREATE TABLE publication(
  id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, lookup TEXT NOT NULL
);
-- Dated issue group. Exact publication, date and issue/volume as supplied.
-- Missing fields never act as wildcards. An issue can contain many articles.
CREATE TABLE issue(
  id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, publication INTEGER NOT NULL REFERENCES publication,
  dated TEXT NOT NULL, number TEXT, volume TEXT, CHECK(length(dated)=10)
);
-- A bibliographic target. Several locators/representations may refer to one work.
-- lead = one local unresolved record, NOT a distinct publication.
CREATE TABLE source(
  id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, kind TEXT NOT NULL,
  heading TEXT, norm TEXT, title TEXT, title_key TEXT,
  issued INTEGER REFERENCES issue, publication INTEGER REFERENCES publication,
  dated TEXT, year INTEGER, number TEXT, volume TEXT,
  confidence TEXT NOT NULL CHECK(confidence IN ('located_citation','page_citation','issue_citation','lead')),
  family TEXT NOT NULL, common_title INTEGER NOT NULL DEFAULT 0
);
-- Never deduplicate a citation simply because its title or locator is common.
-- Keep exact transcribed field variants even when the stable source key agrees.
CREATE TABLE mention(
  id INTEGER PRIMARY KEY, note INTEGER NOT NULL REFERENCES note, ordinal INTEGER NOT NULL,
  source INTEGER NOT NULL REFERENCES source, fields TEXT NOT NULL,
  locator TEXT, printed TEXT, col TEXT, UNIQUE(note,ordinal)
);
CREATE TABLE copy(
  id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, provider TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE, edition TEXT, document TEXT, reader TEXT, access TEXT NOT NULL,
  checked TEXT NOT NULL, metadata TEXT NOT NULL
);
CREATE TABLE address(
  mention INTEGER NOT NULL REFERENCES mention, copy INTEGER NOT NULL REFERENCES copy,
  basis TEXT NOT NULL, scope TEXT NOT NULL, locator TEXT, url TEXT,
  PRIMARY KEY(mention,copy)
) WITHOUT ROWID;
-- The same scan appears in several reports or several issues share a scan.
-- Date coverage is a catalog check. It cannot certify what is printed on a given line.
CREATE TABLE problem(
  mention INTEGER NOT NULL REFERENCES mention, reason TEXT NOT NULL, detail TEXT NOT NULL,
  PRIMARY KEY(mention,reason)
) WITHOUT ROWID;
CREATE TABLE ship_source(
  ship INTEGER NOT NULL REFERENCES ship, source INTEGER NOT NULL REFERENCES source, day TEXT,
  links INTEGER NOT NULL, representative INTEGER REFERENCES mention, flags INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(ship,source)
) WITHOUT ROWID;
-- Shared reporting is a research group only. A date, issue or port can contain unrelated events.
CREATE TABLE reading(
  id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, source INTEGER NOT NULL REFERENCES source,
  reported TEXT NOT NULL, ships INTEGER NOT NULL, listings INTEGER NOT NULL,
  sort_title TEXT NOT NULL, CHECK(ships>=2), UNIQUE(source,reported)
);
CREATE TABLE group_member(
  reading INTEGER NOT NULL REFERENCES reading, ship INTEGER NOT NULL REFERENCES ship,
  PRIMARY KEY(reading,ship)
) WITHOUT ROWID;
CREATE TABLE source_stats(
  source INTEGER PRIMARY KEY REFERENCES source, records INTEGER NOT NULL, notes INTEGER NOT NULL,
  groups INTEGER NOT NULL, days INTEGER NOT NULL, flags INTEGER NOT NULL, copies INTEGER NOT NULL
);
CREATE TABLE ship_stats(
  ship INTEGER PRIMARY KEY REFERENCES ship, links INTEGER NOT NULL, notes INTEGER NOT NULL,
  items INTEGER NOT NULL, sources INTEGER NOT NULL, press INTEGER NOT NULL, issues INTEGER NOT NULL,
  copies INTEGER NOT NULL, groups INTEGER NOT NULL, dated INTEGER NOT NULL, returns INTEGER NOT NULL,
  conflicts INTEGER NOT NULL
);
-- A second label on an existing work does not make it independent.
CREATE TABLE dependency(
  type TEXT NOT NULL, key TEXT NOT NULL, source INTEGER NOT NULL REFERENCES source,
  PRIMARY KEY(type,key,source)
) WITHOUT ROWID;
CREATE TABLE crosswalk(
  ship INTEGER NOT NULL REFERENCES ship, source INTEGER NOT NULL REFERENCES source,
  document TEXT NOT NULL, edition TEXT NOT NULL, number INTEGER, page TEXT, basis TEXT NOT NULL,
  PRIMARY KEY(ship,source,edition,basis)
) WITHOUT ROWID;
-- Indexes created after loading.
-- UK issue candidates from a separate open metadata release. Never infer an article ID.
CREATE TABLE uk_issue(
 code TEXT PRIMARY KEY, dated TEXT NOT NULL, series TEXT NOT NULL, title TEXT,
 rows_json TEXT NOT NULL, titles_json TEXT NOT NULL, providers_json TEXT NOT NULL,
 UNIQUE(series,dated), CHECK(code=series||'-'||replace(dated,'-',''))
) WITHOUT ROWID;
CREATE TABLE uk_match(
 issued INTEGER PRIMARY KEY REFERENCES issue, issue_code TEXT REFERENCES uk_issue, basis TEXT NOT NULL,
 CHECK((issue_code IS NOT NULL)=(basis IN ('code','code-only','masthead','title-range')))
);
-- Narrow, explicit joins to public document leads. Use edition and actual numbering system.
CREATE TABLE linked_document(
 id TEXT NOT NULL UNIQUE, edition TEXT PRIMARY KEY, provider TEXT NOT NULL,
 title TEXT NOT NULL, url TEXT NOT NULL, version TEXT NOT NULL, digest TEXT, issued TEXT,
 CHECK(provider IN ('returns','register','maib'))
) WITHOUT ROWID;
CREATE TABLE linked_page(
 page TEXT PRIMARY KEY, edition TEXT NOT NULL REFERENCES linked_document, number INTEGER NOT NULL,
 system TEXT NOT NULL, url TEXT NOT NULL, UNIQUE(edition,number), UNIQUE(page,edition),
 CHECK((system='pdf' AND number>0) OR (system='ia-leaf' AND number>=0))
) WITHOUT ROWID;
CREATE TABLE upstream(
 ship INTEGER NOT NULL REFERENCES ship, edition TEXT NOT NULL REFERENCES linked_document,
 page TEXT REFERENCES linked_page, basis TEXT NOT NULL, FOREIGN KEY(page,edition) REFERENCES linked_page(page,edition),
 CHECK(basis IN ('ocr_candidate','register_candidate','report_candidate')),
 CHECK((basis='report_candidate')=(page IS NULL))
);
CREATE TABLE page_hint(
 ship INTEGER PRIMARY KEY REFERENCES ship,page TEXT NOT NULL REFERENCES linked_page,
 method TEXT NOT NULL, status TEXT NOT NULL, printed INTEGER,
 line INTEGER, cell INTEGER, alternate INTEGER,
 primary_hits INTEGER NOT NULL, alternate_hits INTEGER NOT NULL,
 down INTEGER CHECK(down BETWEEN 0 AND 1000),
 CHECK((line IS NOT NULL)=(primary_hits=1) AND (alternate IS NOT NULL)=(alternate_hits=1)),
 CHECK(down IS NULL OR line IS NOT NULL)
);
-- indexes
CREATE UNIQUE INDEX upstream_lead ON upstream(ship,edition,ifnull(page,''),basis);
CREATE INDEX upstream_document ON upstream(edition,ship);
CREATE INDEX upstream_page ON upstream(page,ship);
CREATE INDEX upstream_basis ON upstream(basis,ship);
CREATE INDEX same_leaf ON page_hint(page,ship);
CREATE INDEX uk_siblings ON uk_match(issue_code,issued);
CREATE INDEX by_vessel ON ship(sort_name,year,id);
CREATE INDEX by_task ON ship(tier,question,year,id);
CREATE INDEX by_day ON ship(incident,id);
CREATE INDEX by_year ON ship(year,id);
CREATE INDEX by_edition ON entry(list,ship);
CREATE INDEX cited_by ON reference(note,ship);
CREATE INDEX by_title ON source(title_key,id);
CREATE INDEX by_publication ON publication(lookup,id);
CREATE INDEX by_publication_day ON source(publication,dated,id);
CREATE INDEX by_year_pub ON source(year,publication,id);
CREATE INDEX by_day_pub ON source(dated,publication,id);
CREATE INDEX by_family ON source(family,id);
CREATE INDEX by_issue ON source(issued,id);
CREATE INDEX by_doc ON copy(document,id);
CREATE INDEX by_archive ON copy(provider,checked,id);
CREATE INDEX issued_at ON issue(publication,dated,id);
CREATE INDEX by_record ON mention(source,id);
CREATE INDEX by_origin ON address(copy,mention);
CREATE INDEX by_work ON ship_source(source,ship);
CREATE INDEX by_notes ON ship_source(source,day,ship);
CREATE INDEX by_source_group ON reading(source,id);
CREATE INDEX by_count ON reading(ships DESC,id);
CREATE INDEX by_report ON reading(reported,id);
CREATE INDEX related_group ON group_member(ship,reading);
CREATE INDEX by_connections ON source_stats(records DESC,source);
CREATE INDEX by_overlap ON dependency(source,type,key);
CREATE INDEX existing_page ON crosswalk(document,number,ship);
