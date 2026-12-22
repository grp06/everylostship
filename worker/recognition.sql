-- Append after archive.sql on the research DB. Research ownership, publication
-- and eligibility still live in the notebook. No quotes, keys or email addresses.
CREATE TABLE IF NOT EXISTS contributor_handles(
 person TEXT PRIMARY KEY REFERENCES people ON DELETE CASCADE, handle TEXT UNIQUE NOT NULL,
 seen INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO contributor_handles(person,handle) SELECT id,lower(hex(randomblob(16))) FROM people;
CREATE TRIGGER IF NOT EXISTS contributor_created AFTER INSERT ON people
BEGIN
 INSERT INTO contributor_handles(person,handle) VALUES(NEW.id,lower(hex(randomblob(16))));
END;

-- Two identical readings used to be ranked by private creation time. Prefer
-- first publication. Preserve the old ordering for pre-event data.
CREATE INDEX IF NOT EXISTS recognition_event_item ON research_events(item,operation,seq);
DROP VIEW IF EXISTS research_public;
CREATE VIEW research_public AS
SELECT i.* FROM research_items i
WHERE i.shared=1 AND EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=i.subject AND v.question=i.question)
AND (i.other IS NULL OR EXISTS(SELECT 1 FROM coast_visible v WHERE v.id=i.other AND v.question=i.question))
AND NOT EXISTS (SELECT 1 FROM research_items d WHERE d.question=i.question AND d.dedup=i.dedup
 AND d.shared=1 AND (coalesce((SELECT min(seq) FROM research_events WHERE item=d.id AND operation='added'),0),d.created,d.id)
   < (coalesce((SELECT min(seq) FROM research_events WHERE item=i.id AND operation='added'),0),i.created,i.id));

-- A public id is not a grant. Attempts (including anonymous coverage) must
-- never be joined to a contributor. Only extract fields allowed on a record.
CREATE VIEW IF NOT EXISTS recognition_inputs AS
 SELECT v.id,v.question,v.person,n.task,n.created,v.kind,coalesce(v.lhs,v.id) subject,
 v.rhs other,v.tests target,coalesce(v.relation,v.event) predicate,v.event_date value,
 v.citation,v.origin,p.source,p.fingerprint,coalesce(d.signal,v.state) basis
 FROM coast_visible v JOIN coast_notes n ON n.id=v.id
 LEFT JOIN coast_passages p ON p.id=v.passage LEFT JOIN coast_readings d ON d.note=v.id
 WHERE v.kind!='attempt'
 UNION ALL
 SELECT i.id,i.question,i.person,i.task,i.created,i.kind,i.subject,i.other,i.target,
 i.predicate,i.object,i.citation,i.origin,p.source,p.fingerprint,i.basis
 FROM research_public i LEFT JOIN coast_passages p ON p.id=i.passage
 UNION ALL
 SELECT i.id,t.question,i.person,i.task,i.created,'identity',i.subject,i.other,i.alias_ref,
 i.dimension,i.verdict,NULL,NULL,i.pair,NULL,'hypothesis'
 FROM visible_readings v JOIN identity_readings i ON i.id=v.id JOIN coast_tasks t ON t.id=i.task;

-- Stable first-publication order, even across withdrawal and republication.
CREATE TABLE IF NOT EXISTS recognition_publications(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,item TEXT UNIQUE NOT NULL, published INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recognition_entries(
 id TEXT PRIMARY KEY, question TEXT NOT NULL, person TEXT NOT NULL, task TEXT NOT NULL,
 created INTEGER NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, other TEXT,
 target TEXT, predicate TEXT, value TEXT, citation TEXT, origin TEXT, source TEXT,
 fingerprint TEXT, basis TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recognition_question ON recognition_entries(question);
CREATE INDEX IF NOT EXISTS recognition_author ON recognition_entries(person);
CREATE INDEX IF NOT EXISTS recognition_subject ON recognition_entries(subject,predicate);
CREATE INDEX IF NOT EXISTS recognition_other ON recognition_entries(other);
CREATE INDEX IF NOT EXISTS recognition_target ON recognition_entries(target);
CREATE INDEX IF NOT EXISTS recognition_fingerprint ON recognition_entries(fingerprint);

-- Reviews are versioned, attributable operator decisions. A reversal appends
-- a new decision. No decision modifies a volunteer's original submission.
CREATE TABLE IF NOT EXISTS recognition_reviews(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, actor TEXT NOT NULL,
 verdict TEXT NOT NULL CHECK(verdict IN ('support','supersede','decline','reopen')),
 reason TEXT NOT NULL, replacement TEXT, prior INTEGER NOT NULL, at INTEGER NOT NULL,
 CHECK((verdict='supersede')=(replacement IS NOT NULL)), UNIQUE(item,prior)
);
CREATE INDEX IF NOT EXISTS recognition_revisions ON recognition_reviews(item,seq);
CREATE INDEX IF NOT EXISTS recognition_alternative ON recognition_reviews(replacement);
CREATE VIEW IF NOT EXISTS recognition_current AS
 -- A correction needs two public readings. If the earlier author withdraws
 -- just their claim, the other citation can still be reviewed on its own.
 -- A fresh ruling on that citation takes precedence on republication.
 SELECT r.seq,r.item,r.actor,r.verdict,r.reason,r.prior,r.at,
 CASE WHEN r.replacement IS NOT NULL AND EXISTS(SELECT 1 FROM recognition_entries e WHERE e.id=r.item)
 AND NOT EXISTS(SELECT 1 FROM recognition_reviews d WHERE d.item=r.replacement AND d.seq>r.seq)
 THEN r.replacement END replacement FROM recognition_reviews r WHERE NOT EXISTS(
 SELECT 1 FROM recognition_reviews d WHERE d.item=r.item AND d.seq>r.seq);
-- Keep the historical answer visible, but release the assignment when
-- a reviewer rules out that answer or an observation it depends on.
DROP VIEW IF EXISTS research_results;
CREATE VIEW research_results AS
SELECT w.id AS request, a.id AS answer,a.person,a.question
FROM research_assignments l JOIN research_public w ON w.id=l.request
JOIN research_public a ON a.task=l.task AND a.subject=w.subject AND a.person<>w.person
WHERE a.created<=l.expires AND (
 (w.predicate='verify' AND a.kind='review' AND a.basis='separate_records') OR
 (a.kind='claim' AND a.predicate=w.predicate AND a.origin IS NOT NULL)
)
AND NOT EXISTS (SELECT 1 FROM recognition_current d WHERE d.item IN (a.id,a.subject,a.other)
 AND d.verdict IN ('decline','supersede'));

CREATE TRIGGER IF NOT EXISTS reviews_immutable BEFORE UPDATE ON recognition_reviews
BEGIN
 SELECT RAISE(ABORT,'Append a review');
END;
CREATE TRIGGER IF NOT EXISTS reviews_retained BEFORE DELETE ON recognition_reviews
BEGIN
 SELECT RAISE(ABORT,'Append a review');
END;

-- Candidates compete for a single outcome. The winner is the first eligible
-- public contribution, never the earliest private draft or the highest score.
CREATE TABLE IF NOT EXISTS recognition_candidates(
 slot TEXT NOT NULL, item TEXT NOT NULL, via TEXT NOT NULL, person TEXT NOT NULL,
 question TEXT NOT NULL, rule TEXT NOT NULL, points INTEGER NOT NULL, priority INTEGER NOT NULL,
 PRIMARY KEY(slot,item,via)
);
CREATE INDEX IF NOT EXISTS candidate_question ON recognition_candidates(question);
CREATE INDEX IF NOT EXISTS candidate_item ON recognition_candidates(item);
CREATE INDEX IF NOT EXISTS candidate_rank ON recognition_candidates(slot,priority);
CREATE TABLE IF NOT EXISTS recognition_awards(
 slot TEXT PRIMARY KEY, item TEXT NOT NULL, via TEXT NOT NULL, person TEXT NOT NULL,
 rule TEXT NOT NULL, points INTEGER NOT NULL CHECK(points>0), version INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS awards_item ON recognition_awards(item);
CREATE INDEX IF NOT EXISTS awards_person ON recognition_awards(person);
CREATE TABLE IF NOT EXISTS recognition_ledger(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL, item TEXT NOT NULL,
 via TEXT NOT NULL, rule TEXT NOT NULL, delta INTEGER NOT NULL, version INTEGER NOT NULL,
 at INTEGER NOT NULL, cause TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_owner ON recognition_ledger(person,seq);
CREATE TRIGGER IF NOT EXISTS ledger_immutable BEFORE UPDATE ON recognition_ledger
BEGIN
 SELECT RAISE(ABORT,'Append a reversal');
END;
CREATE TRIGGER IF NOT EXISTS ledger_retained BEFORE DELETE ON recognition_ledger
BEGIN
 SELECT RAISE(ABORT,'Append a reversal');
END;

-- Each trigger below completes inside the publication/review transaction.
-- The writer is serialized by SQLite. Scratch tables are empty at commit.
CREATE TABLE IF NOT EXISTS recognition_refresh(question TEXT NOT NULL,cause TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recognition_dirty(slot TEXT PRIMARY KEY);
CREATE TRIGGER IF NOT EXISTS ledger_award AFTER INSERT ON recognition_awards
BEGIN
 INSERT INTO recognition_ledger(person,item,via,rule,delta,version,at,cause)
 SELECT NEW.person,NEW.item,NEW.via,NEW.rule,NEW.points,NEW.version,
 cast(unixepoch('subsec')*1000 AS INTEGER),cause FROM recognition_refresh LIMIT 1;
END;
CREATE TRIGGER IF NOT EXISTS ledger_revoke AFTER DELETE ON recognition_awards
BEGIN
 INSERT INTO recognition_ledger(person,item,via,rule,delta,version,at,cause)
 SELECT OLD.person,OLD.item,OLD.via,OLD.rule,-OLD.points,OLD.version,
 cast(unixepoch('subsec')*1000 AS INTEGER),cause FROM recognition_refresh LIMIT 1;
END;

-- Do not infer independence from a new URL, or truth from a matching quote.
-- A reviewed correction replaces the conclusion, not the underlying citation.
CREATE VIEW IF NOT EXISTS recognition_assessed AS
 SELECT e.*,p.seq,r.verdict,r.reason,r.seq revision,
 old.id corrected,old.person corrected_author
 FROM recognition_entries e JOIN recognition_publications p ON p.item=e.id
 LEFT JOIN recognition_current r ON r.item=e.id
 LEFT JOIN recognition_current fix ON fix.replacement=e.id
 LEFT JOIN recognition_entries old ON old.id=fix.item;
CREATE VIEW IF NOT EXISTS recognition_eligible AS
 SELECT a.* FROM recognition_assessed a JOIN verified_people v ON v.id=a.person
 WHERE coalesce(a.verdict,'') NOT IN ('supersede','decline')
 AND NOT EXISTS(SELECT 1 FROM recognition_current d WHERE d.item IN (a.subject,a.other)
 AND d.verdict='decline');

CREATE VIEW IF NOT EXISTS recognition_rules AS
 -- A matched original observation or reviewed document. The same source
 -- cannot be harvested repeatedly by changing the question or page label.
 SELECT 'source:'||a.source slot,a.id item,a.id via,a.person,a.question,'source' rule,2 points,a.seq priority
 FROM recognition_eligible a WHERE a.kind='fact' AND a.source IS NOT NULL
 AND (a.origin IS NOT NULL OR a.verdict='support') AND coalesce(a.reason,'')<>'incident_area'
 AND NOT EXISTS (SELECT 1 FROM recognition_entries b JOIN recognition_publications bp ON bp.item=b.id
 WHERE b.fingerprint=a.fingerprint AND b.source<>a.source AND bp.seq<a.seq AND b.kind='fact'
 AND NOT EXISTS (SELECT 1 FROM recognition_current d WHERE d.item=b.id AND d.verdict='decline'))
 UNION ALL
 -- One award per documented field on this observation. An alternate date
 -- cannot displace an earlier award merely because a participant disagrees.
 SELECT 'field:'||a.subject||':'||a.predicate,a.id,a.id,a.person,a.question,
 CASE WHEN a.corrected_author<>a.person THEN 'correction' ELSE 'finding' END,
 CASE WHEN a.corrected_author<>a.person THEN 10 ELSE 5 END,
 CASE WHEN a.corrected IS NOT NULL THEN 0 ELSE a.seq END
 FROM recognition_eligible a WHERE a.kind='claim' AND a.basis!='reference_only'
 AND (a.corrected IS NOT NULL OR a.verdict='support' OR (a.origin IS NOT NULL AND a.basis IN ('quoted','independent')))
 AND (a.target IS NULL OR a.corrected IS NOT NULL OR
 (a.verdict='support' AND a.reason='document_checked' AND NOT EXISTS(SELECT 1 FROM recognition_entries b WHERE b.id=a.target))
 OR EXISTS (SELECT 1 FROM recognition_entries b
 WHERE b.id=a.target AND lower(b.value)<>lower(a.value)))
 AND NOT EXISTS(SELECT 1 FROM recognition_current d JOIN recognition_entries b ON b.id=d.item
 WHERE b.subject=a.subject AND b.predicate=a.predicate AND lower(b.value)=lower(a.value)
 AND d.verdict='supersede')
 UNION ALL
 SELECT 'check:'||a.subject||':'||a.predicate,a.id,a.id,a.person,a.question,'corroboration',5,a.seq
 FROM recognition_eligible a JOIN recognition_eligible b ON b.id=a.target
 WHERE a.kind='claim' AND b.kind='claim' AND a.person<>b.person
 AND a.predicate=b.predicate AND a.subject=b.subject AND lower(a.value)=lower(b.value)
 AND NOT EXISTS(SELECT 1 FROM recognition_current d JOIN recognition_entries old ON old.id=d.item
 WHERE old.subject=a.subject AND old.predicate=a.predicate AND lower(old.value)=lower(a.value)
 AND d.verdict='supersede')
 AND a.source<>b.source AND (a.basis='independent' AND a.origin<>b.origin OR
 (a.verdict='support' AND a.reason='independent_record' AND (b.verdict='support' OR b.corrected IS NOT NULL)))
 UNION ALL
 SELECT 'comparison:'||a.subject,a.id,a.id,a.person,a.question,'comparison',5,a.seq
 FROM recognition_eligible a WHERE (a.kind='review' AND a.basis='separate_records')
 OR (a.kind='link' AND a.basis='comparison')
 UNION ALL
 SELECT 'identity:'||a.source||':'||a.predicate,a.id,a.id,a.person,a.question,'identification',25,a.seq
 FROM recognition_eligible a WHERE a.kind='identity' AND a.verdict='support'
 AND a.predicate='vessel' AND a.value='same';
-- First reviewed broad incident area per town. A route, reported mention,
-- unplaced pointer or guessed cell never qualifies. Never create a map pin.
CREATE VIEW IF NOT EXISTS recognition_area AS
 SELECT 'area:'||a.question||':'||lower(m.anchor) slot,a.id item,a.id via,a.person,a.question,
 'area' rule,15 points,a.seq priority
 FROM recognition_eligible a JOIN discovery_mentions m ON m.note=a.id
 WHERE m.role='town' AND a.kind='fact' AND a.origin IS NOT NULL
 AND a.predicate<>'mention' AND a.verdict='support' AND a.reason='incident_area';
CREATE VIEW IF NOT EXISTS recognition_reuse AS
 -- A separate author's qualifying follow-up, once per observation. No
 -- bonuses from unverified URLs, self-references or merely opening a prompt.
 SELECT 'reuse:'||b.id slot,b.id item,a.id via,b.person,a.question,'reuse' rule,2 points,a.seq priority
 FROM recognition_eligible a JOIN recognition_eligible b ON b.id=a.subject
 WHERE a.kind='claim' AND a.person<>b.person AND a.source<>b.source
 AND a.corrected IS NULL
 AND (a.target IS NULL OR EXISTS(SELECT 1 FROM recognition_entries prior WHERE prior.id=a.target AND lower(prior.value)=lower(a.value)))
 AND b.kind='fact' AND (b.origin IS NOT NULL OR b.verdict='support')
 AND EXISTS(SELECT 1 FROM recognition_candidates c WHERE c.item=a.id AND NOT EXISTS(
 SELECT 1 FROM recognition_candidates x WHERE x.slot=c.slot AND (x.priority,x.item,x.via)<(c.priority,c.item,c.via)));

CREATE VIEW IF NOT EXISTS recognition_winners AS
 SELECT c.* FROM recognition_dirty d CROSS JOIN recognition_candidates c ON c.slot=d.slot
 WHERE NOT EXISTS(SELECT 1 FROM recognition_candidates b WHERE b.slot=c.slot
 AND (b.priority,b.item,b.via)<(c.priority,c.item,c.via));

CREATE TRIGGER IF NOT EXISTS recognition_reconcile AFTER INSERT ON recognition_refresh
BEGIN
 -- Only this question's public projections can have changed. Secondary
 -- endpoints in other questions are explicitly queued by the event trigger.
 DELETE FROM recognition_entries WHERE question=NEW.question AND id NOT IN
 (SELECT id FROM recognition_inputs WHERE question=NEW.question);
 INSERT OR IGNORE INTO recognition_entries SELECT * FROM recognition_inputs WHERE question=NEW.question;
 INSERT OR IGNORE INTO recognition_publications(item,published)
 SELECT id,CASE WHEN NEW.cause='migration' THEN created ELSE cast(unixepoch('subsec')*1000 AS INTEGER) END
 FROM recognition_entries e WHERE question=NEW.question AND NOT EXISTS
 (SELECT 1 FROM recognition_publications p WHERE p.item=e.id) ORDER BY created,id;

 INSERT OR IGNORE INTO recognition_dirty SELECT slot FROM recognition_candidates WHERE question=NEW.question;
 DELETE FROM recognition_candidates WHERE question=NEW.question;
 INSERT INTO recognition_candidates SELECT * FROM recognition_rules WHERE question=NEW.question;
 INSERT INTO recognition_candidates SELECT * FROM recognition_area WHERE question=NEW.question;
 INSERT INTO recognition_candidates SELECT * FROM recognition_reuse WHERE question=NEW.question;
 INSERT OR IGNORE INTO recognition_dirty SELECT slot FROM recognition_candidates WHERE question=NEW.question;

 DELETE FROM recognition_awards WHERE slot IN (SELECT slot FROM recognition_dirty)
 AND NOT EXISTS(SELECT 1 FROM recognition_winners w WHERE w.slot=recognition_awards.slot
 AND w.item=recognition_awards.item AND w.via=recognition_awards.via
 AND w.rule=recognition_awards.rule AND w.points=recognition_awards.points);
 INSERT OR IGNORE INTO recognition_awards(slot,item,via,person,rule,points,version)
 SELECT slot,item,via,person,rule,points,1 FROM recognition_winners;
 DELETE FROM recognition_dirty;
 DELETE FROM recognition_refresh WHERE rowid=NEW.rowid;
END;

CREATE INDEX IF NOT EXISTS recognition_fingerprint_passages ON coast_passages(fingerprint);
CREATE INDEX IF NOT EXISTS recognition_tasks ON coast_tasks(question,id);
CREATE INDEX IF NOT EXISTS recognition_alias ON identity_readings(alias_ref);
CREATE TRIGGER IF NOT EXISTS recognition_event AFTER INSERT ON research_events
BEGIN
 INSERT INTO recognition_refresh VALUES(NEW.question,NEW.operation);
 INSERT INTO recognition_refresh
 SELECT DISTINCT t.question,NEW.operation FROM identity_readings i JOIN coast_tasks t ON t.id=i.task
 WHERE i.shared=1 AND t.question<>NEW.question AND
 (i.subject=NEW.item OR i.other=NEW.item OR i.alias_ref=NEW.item OR
 i.other IN (SELECT n.id FROM coast_tasks k JOIN coast_notes n ON n.task=k.id WHERE k.question=NEW.question) OR
 i.alias_ref IN (SELECT id FROM research_items WHERE question=NEW.question))
 UNION
 SELECT DISTINCT t.question,NEW.operation FROM coast_notes n JOIN coast_tasks t ON t.id=n.task
 WHERE t.question<>NEW.question AND n.rhs IN
 (SELECT a.id FROM coast_tasks k JOIN coast_notes a ON a.task=k.id WHERE k.question=NEW.question)
 UNION
 SELECT DISTINCT r.question,NEW.operation FROM recognition_entries r JOIN coast_passages p ON p.fingerprint=r.fingerprint
 JOIN coast_notes a ON a.passage=p.id WHERE a.id=NEW.item AND r.question<>NEW.question;
END;
CREATE TRIGGER IF NOT EXISTS recognition_identity_new AFTER INSERT ON identity_readings WHEN NEW.shared=1
BEGIN
 INSERT INTO recognition_refresh SELECT question,'added' FROM coast_tasks WHERE id=NEW.task;
END;
CREATE TRIGGER IF NOT EXISTS recognition_identity_change AFTER UPDATE OF shared ON identity_readings WHEN NEW.shared<>OLD.shared
BEGIN
 INSERT INTO recognition_refresh SELECT question,CASE NEW.shared WHEN 1 THEN 'added' ELSE 'removed' END
 FROM coast_tasks WHERE id=NEW.task;
END;
CREATE TRIGGER IF NOT EXISTS recognition_verified AFTER INSERT ON google_accounts
BEGIN
 INSERT INTO recognition_refresh SELECT DISTINCT question,'verification' FROM recognition_entries WHERE person=NEW.person;
END;
CREATE TRIGGER IF NOT EXISTS recognition_unverified AFTER DELETE ON google_accounts
BEGIN
 INSERT INTO recognition_refresh SELECT DISTINCT question,'verification' FROM recognition_entries WHERE person=OLD.person;
END;
CREATE TRIGGER IF NOT EXISTS recognition_link AFTER UPDATE OF github_id ON people WHEN NEW.github_id IS NOT OLD.github_id
BEGIN
 INSERT INTO recognition_refresh SELECT DISTINCT question,'verification' FROM recognition_entries WHERE person=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS recognition_reviewed AFTER INSERT ON recognition_reviews
BEGIN
 INSERT INTO recognition_refresh SELECT DISTINCT x.question,NEW.verdict FROM recognition_entries e
 JOIN recognition_entries x ON x.fingerprint=e.fingerprint OR x.other=e.id OR x.question=e.question
 WHERE e.id=NEW.item;
END;

-- Install first publications in one ordered pass. Ordering must not depend
-- on the order SQLite happens to visit distinct questions during backfill.
CREATE TABLE IF NOT EXISTS recognition_version(version INTEGER PRIMARY KEY);
INSERT OR IGNORE INTO recognition_publications(item,published)
 SELECT id,created FROM recognition_inputs WHERE NOT EXISTS(SELECT 1 FROM recognition_version WHERE version=1)
 ORDER BY created,id;
INSERT INTO recognition_refresh SELECT DISTINCT question,'migration' FROM recognition_inputs
 WHERE NOT EXISTS(SELECT 1 FROM recognition_version WHERE version=1);
INSERT OR IGNORE INTO recognition_version VALUES(1);

-- Notifications store only pointers. Their contents and recipients are
-- resolved against live entries at read time. An old response is never a
-- shortcut to a now-withdrawn target.
CREATE TABLE IF NOT EXISTS recognition_signals(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, revision INTEGER NOT NULL,
 UNIQUE(item,revision)
);
INSERT OR IGNORE INTO recognition_signals(item,revision)
 SELECT item,0 FROM recognition_publications ORDER BY seq;
CREATE TRIGGER IF NOT EXISTS recognition_posted AFTER INSERT ON recognition_publications
BEGIN
 INSERT INTO recognition_signals(item,revision) VALUES(NEW.item,0);
END;
CREATE TRIGGER IF NOT EXISTS recognition_decided AFTER INSERT ON recognition_reviews
BEGIN
 INSERT INTO recognition_signals(item,revision) VALUES(NEW.item,NEW.seq);
END;

CREATE VIEW IF NOT EXISTS recognition_notifications AS
 SELECT s.seq,s.item,e.id original,e.person recipient FROM recognition_signals s
 JOIN recognition_entries a ON a.id=s.item JOIN recognition_entries e ON e.id IN (a.target,a.subject,a.other)
 WHERE s.revision=0 AND e.person<>a.person
 AND NOT EXISTS(SELECT 1 FROM recognition_current d WHERE d.item=a.id AND d.verdict IN ('supersede','decline'))
 AND NOT EXISTS(SELECT 1 FROM recognition_current d JOIN recognition_entries x ON x.id=d.item
 WHERE d.replacement=a.id AND x.person=e.person)
 UNION ALL
 SELECT s.seq,b.id,a.id,a.person FROM recognition_signals s
 JOIN recognition_current r ON r.seq=s.revision JOIN recognition_entries a ON a.id=r.item
 JOIN recognition_entries b ON b.id=r.replacement WHERE b.person<>a.person;

CREATE VIEW IF NOT EXISTS recognition_feed AS
 SELECT e.id,e.person,e.subject,e.question,e.kind,e.predicate,e.value,e.citation,e.source,e.basis,e.origin,
 e.revision,e.verdict,e.reason,e.corrected,
 (SELECT value FROM recognition_entries x WHERE x.id=e.corrected) previous_value,
 (SELECT b.value FROM recognition_current d JOIN recognition_entries b ON b.id=d.replacement WHERE d.item=e.id) new_value,
 e.seq,p.published,h.handle,coalesce(u.github,u.alias) byline,
 t.handle trip,n.name vessel,coalesce(m.anchor,place.name) area,
 CASE WHEN e.verdict='supersede' THEN 'corrected'
 WHEN e.verdict='decline' OR e.corrected IS NOT NULL THEN 'published'
 WHEN (e.kind='claim' AND EXISTS(SELECT 1 FROM recognition_entries x
 WHERE x.subject=e.subject AND x.kind='claim' AND x.predicate=e.predicate
 AND lower(x.value)<>lower(e.value) AND (x.target=e.id OR x.id=e.target OR e.basis='reader_reported')
 AND NOT EXISTS(SELECT 1 FROM recognition_current d WHERE d.item=x.id AND d.verdict IN ('supersede','decline'))))
 OR (e.kind='identity' AND EXISTS(SELECT 1 FROM recognition_entries x
 WHERE x.kind='identity' AND x.source=e.source AND x.predicate=e.predicate AND x.value<>e.value))
 OR (e.kind='fact' AND EXISTS(SELECT 1 FROM recognition_entries x
 WHERE x.subject=e.id AND x.predicate='contradicts'))
 THEN 'disputed' ELSE 'published' END status,
 CASE WHEN e.corrected IS NOT NULL THEN 'correction'
 WHEN e.kind='identity' THEN 'identification'
 WHEN e.reason='incident_area' THEN 'discovery'
 WHEN e.kind='fact' OR e.basis='reference_only' THEN 'source'
 WHEN e.predicate='contradicts' OR (e.kind='claim' AND lower(prior.value)<>lower(e.value)) THEN 'challenge'
 WHEN EXISTS(SELECT 1 FROM recognition_awards a WHERE a.item=e.id AND a.rule='corroboration')
 OR (e.predicate='corroborates' AND e.basis='separate_records') THEN 'corroboration'
 WHEN e.kind='claim' AND prior.id IS NULL AND (e.origin IS NOT NULL OR e.verdict='support') AND coalesce(e.verdict,'') NOT IN ('decline','supersede') THEN 'discovery' ELSE 'extension' END type,
 coalesce((SELECT sum(points) FROM recognition_awards a WHERE a.item=e.id),0) points,
 (SELECT group_concat(rule) FROM recognition_awards a WHERE a.item=e.id) rules
 FROM recognition_assessed e JOIN recognition_publications p ON p.item=e.id
 JOIN people u ON u.id=e.person JOIN contributor_handles h ON h.person=e.person
 JOIN coast_tasks k ON k.id=e.task JOIN investigation_handles t ON t.run=k.run
 JOIN coast_questions q ON q.id=e.question JOIN coast_places place ON place.id=q.place
 JOIN coast_notes n ON n.id=e.subject LEFT JOIN discovery_mentions m ON m.note=e.subject
 LEFT JOIN recognition_entries prior ON prior.id=e.target;
CREATE INDEX IF NOT EXISTS recognition_pair ON recognition_entries(source,predicate);
