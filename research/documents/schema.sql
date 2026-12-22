-- Snapshot only. Never install in a contributions database.
CREATE TABLE snapshot(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE collection(id TEXT PRIMARY KEY, metadata TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE document(
 id TEXT PRIMARY KEY, collection TEXT NOT NULL REFERENCES collection, title TEXT NOT NULL,
 original TEXT NOT NULL UNIQUE, kind TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE edition(
 id TEXT PRIMARY KEY, document TEXT NOT NULL REFERENCES document, version TEXT NOT NULL,
 published TEXT, coverage TEXT, digest TEXT, rights TEXT, UNIQUE(document,version)
) WITHOUT ROWID;
CREATE TABLE representation(
 url TEXT PRIMARY KEY, edition TEXT NOT NULL REFERENCES edition, kind TEXT NOT NULL, digest TEXT
) WITHOUT ROWID;
CREATE INDEX formats ON representation(edition);
-- Number is a physical sequence in the stated system, never the printed folio.
CREATE TABLE leaf(
 edition TEXT NOT NULL REFERENCES edition, number INTEGER NOT NULL, system TEXT NOT NULL,
 id TEXT NOT NULL UNIQUE, PRIMARY KEY(edition,number),
 CHECK((system='pdf' AND number>0) OR (system='ia-leaf' AND number>=0))
) WITHOUT ROWID;
-- Integer keys in this file are local join keys only.
CREATE TABLE subject(
 id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,
 name TEXT NOT NULL, year INTEGER, date TEXT, craft TEXT, cause TEXT, status TEXT, mapped INTEGER NOT NULL
);
CREATE TABLE citation(
 subject INTEGER NOT NULL REFERENCES subject, edition TEXT NOT NULL REFERENCES edition,
 number INTEGER, basis TEXT NOT NULL, locator TEXT NOT NULL, variant TEXT, FOREIGN KEY(edition,number) REFERENCES leaf(edition,number)
);
CREATE TABLE interpretation(
 subject INTEGER NOT NULL REFERENCES subject, edition TEXT NOT NULL REFERENCES edition,
 role TEXT NOT NULL CHECK(role IN ('incident','departure','destination','registration','context','route','review','date')),
 area TEXT, country TEXT, certainty TEXT NOT NULL, method TEXT NOT NULL, detail TEXT, page TEXT REFERENCES leaf(id)
);
-- Cross-references are questions of identity, never automatic merges.
CREATE TABLE connection(
 case_id INTEGER NOT NULL REFERENCES subject, candidate INTEGER NOT NULL REFERENCES subject,
 PRIMARY KEY(case_id,candidate)
) WITHOUT ROWID;
CREATE INDEX candidates ON connection(candidate);
CREATE TABLE opportunity(
 id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, subject INTEGER NOT NULL REFERENCES subject,
 related INTEGER REFERENCES subject, collection TEXT NOT NULL REFERENCES collection,
 year INTEGER, vessel TEXT NOT NULL, priority TEXT, type TEXT NOT NULL, difficulty TEXT NOT NULL,
 reason TEXT NOT NULL REFERENCES prompt, info TEXT NOT NULL
);
CREATE TABLE totals(
 edition TEXT NOT NULL REFERENCES edition, number INTEGER NOT NULL, ships INTEGER NOT NULL, citations INTEGER NOT NULL,
 PRIMARY KEY(edition,number)
) WITHOUT ROWID;
CREATE TABLE prompt(
 reason TEXT PRIMARY KEY, question TEXT NOT NULL, interest TEXT NOT NULL, evidence TEXT NOT NULL
) WITHOUT ROWID;
-- Indexes are also emitted after bulk import.
-- indexes
CREATE UNIQUE INDEX citation_once ON citation(subject,edition,ifnull(number,-1),basis,locator);
CREATE INDEX by_page ON citation(edition,number,subject);
CREATE INDEX page_subject ON citation(edition,subject);
CREATE INDEX by_subject ON interpretation(subject);
CREATE INDEX by_area ON interpretation(area COLLATE NOCASE,role,subject);
CREATE INDEX by_country ON interpretation(country,role,subject);
CREATE INDEX by_role ON interpretation(role,subject);
CREATE INDEX by_ship ON opportunity(subject);
CREATE INDEX by_related ON opportunity(related);
CREATE INDEX by_priority ON opportunity(priority);
CREATE INDEX by_collection ON opportunity(collection);
CREATE INDEX by_type ON opportunity(type);
CREATE INDEX by_difficulty ON opportunity(difficulty);
CREATE INDEX by_year ON opportunity(year);
CREATE INDEX by_vessel ON opportunity(vessel);
CREATE INDEX by_title ON document(collection,id);
