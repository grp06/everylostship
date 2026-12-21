CREATE TABLE world_info(id INTEGER PRIMARY KEY, metadata TEXT NOT NULL);
CREATE TABLE gazetteer(id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL,
 admin TEXT NOT NULL, kind TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, population INTEGER NOT NULL);
CREATE TABLE gazetteer_terms(term TEXT NOT NULL, place TEXT NOT NULL, PRIMARY KEY(term,place)) WITHOUT ROWID;
CREATE INDEX gazetteer_place ON gazetteer_terms(place);
CREATE INDEX gazetteer_y ON gazetteer(lat,lon);
CREATE TABLE waters(place TEXT PRIMARY KEY,south REAL,west REAL,north REAL,east REAL,rings TEXT NOT NULL);
CREATE TABLE chart_cells(y INTEGER NOT NULL,x INTEGER NOT NULL,band TEXT NOT NULL,n INTEGER NOT NULL,
 PRIMARY KEY(y,x,band)) WITHOUT ROWID;
