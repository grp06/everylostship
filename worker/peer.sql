-- Evidence policy v2. Source receipts are private. All conclusions below are
-- derived from live publications inside the existing recognition transaction.
CREATE TABLE IF NOT EXISTS peer_consent(run TEXT PRIMARY KEY REFERENCES runs);
CREATE TABLE IF NOT EXISTS peer_checks(
 item TEXT PRIMARY KEY REFERENCES research_items,
 method TEXT NOT NULL CHECK(method IN ('direct','parallel')),
 family TEXT, fingerprint TEXT NOT NULL, sequences TEXT NOT NULL CHECK(json_valid(sequences))
);
CREATE TABLE IF NOT EXISTS peer_support(
 item TEXT PRIMARY KEY, question TEXT NOT NULL, subject TEXT NOT NULL, predicate TEXT NOT NULL,
 value TEXT NOT NULL, person TEXT NOT NULL, family TEXT NOT NULL, fingerprint TEXT NOT NULL, seq INTEGER NOT NULL,
 UNIQUE(subject,predicate,person), UNIQUE(subject,predicate,family), UNIQUE(subject,predicate,fingerprint)
);
CREATE INDEX IF NOT EXISTS peer_support_area ON peer_support(question);
CREATE INDEX IF NOT EXISTS peer_support_value ON peer_support(subject,predicate,value,seq);
CREATE TABLE IF NOT EXISTS peer_state(
 item TEXT PRIMARY KEY, question TEXT NOT NULL, subject TEXT NOT NULL, predicate TEXT NOT NULL, value TEXT NOT NULL,
 matched INTEGER NOT NULL, counted INTEGER NOT NULL, support INTEGER NOT NULL,
 status TEXT NOT NULL, replacement TEXT, corrects TEXT
);
CREATE INDEX IF NOT EXISTS peer_state_area ON peer_state(question,subject,predicate);
CREATE INDEX IF NOT EXISTS peer_state_value ON peer_state(subject,predicate,value);
CREATE INDEX IF NOT EXISTS peer_replaced ON peer_state(replacement);

-- Independent support is a conservative proxy. Count a contributor and a
-- publisher family at most once per field, even on opposite sides. Reject
-- duplicates and overlapping quotes before the deterministic first-public pass.
CREATE VIEW IF NOT EXISTS peer_readings AS
 SELECT a.id,a.question,a.subject,a.predicate,a.value,a.person,p.family,p.fingerprint,a.seq,p.sequences
 FROM recognition_eligible a JOIN peer_checks p ON p.item=a.id
 WHERE p.family IS NOT NULL AND a.basis='reader_reported';

-- A new verified report cannot overturn another matched date by outvoting it.
-- Two checked records may replace an unmatched, specifically challenged date.
CREATE VIEW IF NOT EXISTS peer_replacements AS
 SELECT prior.id original,a.id replacement,a.question,a.subject,a.predicate,a.value,a.seq
 FROM recognition_eligible a JOIN recognition_eligible prior ON prior.id=a.target
 JOIN peer_support s ON s.item=a.id
 JOIN research_items i ON i.id=a.id
 WHERE prior.basis='reader_reported' AND prior.value<>a.value AND prior.person<>a.person
 AND coalesce(prior.verdict,'reopen')='reopen' AND prior.corrected IS NULL AND a.corrected IS NULL
 AND i.qualification IN ('different_stage','publication_date','later_observation','time_zone','date_conflict')
 AND NOT EXISTS(SELECT 1 FROM peer_checks p WHERE p.item=prior.id)
 AND EXISTS(SELECT 1 FROM peer_support y WHERE y.subject=a.subject AND y.predicate=a.predicate
  AND y.value=a.value AND y.item<>a.id AND y.person<>prior.person)
 AND NOT EXISTS(SELECT 1 FROM recognition_eligible x LEFT JOIN peer_checks p ON p.item=x.id
 WHERE x.subject=a.subject AND x.predicate=a.predicate AND x.value<>a.value
 AND (p.item IS NOT NULL OR x.verdict='support' OR x.corrected IS NOT NULL OR x.origin IS NOT NULL));

-- A field can earn a finding or a correction, plus two separate checks. A lead
-- earns reuse only when another contributor provides a checked finding.
CREATE VIEW IF NOT EXISTS peer_credit AS
 SELECT 'field:'||s.subject||':'||s.predicate slot,s.item,s.item via,s.person,s.question,
 CASE WHEN a.corrects IS NULL THEN 'finding' ELSE 'correction' END rule,
 CASE WHEN a.corrects IS NULL THEN 5 ELSE 10 END points,
 CASE WHEN a.corrects IS NULL THEN s.seq ELSE 0 END priority
 FROM peer_support s JOIN peer_state a ON a.item=s.item
 WHERE a.corrects IS NOT NULL OR NOT EXISTS (SELECT 1 FROM peer_state x WHERE x.subject=s.subject AND x.predicate=s.predicate
 AND x.corrects IS NOT NULL AND x.item<>s.item)
 UNION ALL
 SELECT 'check:'||s.subject||':'||s.predicate,s.item,s.item,s.person,s.question,'corroboration',5,s.seq
 FROM peer_support s JOIN peer_state a ON a.item=s.item
 WHERE a.support>=2 AND EXISTS (SELECT 1 FROM recognition_candidates c JOIN peer_support p ON p.item=c.item
 WHERE c.slot='field:'||s.subject||':'||s.predicate AND c.item<>s.item AND p.value=s.value
 AND NOT EXISTS (SELECT 1 FROM recognition_candidates y WHERE y.slot=c.slot AND (y.priority,y.item)<(c.priority,c.item)))
 UNION ALL
 -- Reward a separately documented conflicting date once per field, even
 -- when a third source agrees with the first. No points for a vote.
 SELECT 'challenge:'||s.subject||':'||s.predicate,s.item,s.item,s.person,s.question,'challenge',5,s.seq
 FROM peer_support s JOIN peer_state a ON a.item=s.item
 WHERE a.status='disputed' AND a.corrects IS NULL AND EXISTS (
 SELECT 1 FROM recognition_candidates c JOIN peer_support p ON p.item=c.item
 WHERE c.slot='field:'||s.subject||':'||s.predicate AND p.value<>s.value
 AND NOT EXISTS (SELECT 1 FROM recognition_candidates y WHERE y.slot=c.slot AND (y.priority,y.item)<(c.priority,c.item)))
 UNION ALL
 SELECT 'reuse:'||b.id,b.id,s.item,b.person,s.question,'reuse',2,s.seq
 FROM peer_support s JOIN recognition_eligible b ON b.id=s.subject
 JOIN peer_state a ON a.item=s.item JOIN recognition_entries e ON e.id=s.item
 WHERE b.basis IN ('archive','document') AND s.person<>b.person AND b.source<>e.source AND a.corrects IS NULL
 AND e.target IS NULL;

-- A strong same-day observation pair can qualify a town without asserting a
-- wreck position. Require two independent authors and an outside comparison.
CREATE VIEW IF NOT EXISTS peer_pairs AS
 SELECT i.id,i.question,i.source,i.person,i.seq,a.id anchor,a.person finder,m.anchor town,
 x.seq first_seq FROM recognition_eligible i JOIN identity_readings d ON d.id=i.id
 JOIN recognition_eligible x ON x.id=i.subject JOIN recognition_eligible y ON y.id=i.other
 JOIN coast_notes a0 ON a0.id=x.id JOIN coast_notes b0 ON b0.id=y.id
 JOIN recognition_entries a ON a.id=x.id JOIN discovery_mentions m ON m.note=x.id
 JOIN discovery_mentions n ON n.note=y.id
 WHERE i.kind='identity' AND i.predicate='vessel' AND i.value='same'
 AND x.question=y.question AND m.role='town' AND n.role='town' AND lower(m.anchor)=lower(n.anchor)
 AND x.person<>y.person AND i.person NOT IN (x.person,y.person)
 AND x.origin<>y.origin AND x.source<>y.source AND length(x.value)=10 AND x.value=y.value
 AND x.predicate=y.predicate AND x.predicate<>'mention' AND lower(a0.name)=lower(b0.name)
 AND a0.craft=b0.craft AND EXISTS(SELECT 1 FROM json_each(d.reasons) WHERE value='distinct_source_series')
 AND NOT EXISTS(SELECT 1 FROM recognition_entries z WHERE z.kind='identity' AND z.source=i.source
 AND z.predicate='vessel' AND z.value<>'same');

DROP TRIGGER IF EXISTS recognition_reconcile;
CREATE TRIGGER recognition_reconcile AFTER INSERT ON recognition_refresh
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
 DELETE FROM peer_state WHERE question=NEW.question;
 DELETE FROM peer_support WHERE question=NEW.question;
 INSERT OR IGNORE INTO peer_support
 SELECT r.id,r.question,r.subject,r.predicate,r.value,r.person,r.family,r.fingerprint,r.seq
 FROM peer_readings r WHERE r.question=NEW.question
 AND NOT EXISTS (SELECT 1 FROM peer_readings x WHERE x.subject=r.subject AND x.predicate=r.predicate
 AND x.seq<r.seq AND x.family<>r.family AND EXISTS (
 SELECT 1 FROM json_each(x.sequences) a JOIN json_each(r.sequences) b ON a.value=b.value))
 ORDER BY r.seq;

 INSERT INTO peer_state
 SELECT e.id,e.question,e.subject,e.predicate,e.value,p.item IS NOT NULL,s.item IS NOT NULL,
 (SELECT count(*) FROM peer_support x WHERE x.subject=e.subject AND x.predicate=e.predicate AND x.value=e.value),
 'reported',NULL,NULL
 FROM recognition_eligible e LEFT JOIN peer_checks p ON p.item=e.id LEFT JOIN peer_support s ON s.item=e.id
 WHERE e.question=NEW.question AND e.kind='claim' AND e.basis='reader_reported';
 UPDATE peer_state SET replacement=(SELECT replacement FROM peer_replacements x
 WHERE x.original=peer_state.item ORDER BY x.seq LIMIT 1) WHERE question=NEW.question;
 UPDATE peer_state SET corrects=(SELECT a.item FROM peer_state a WHERE a.replacement=peer_state.item LIMIT 1),
 status=CASE WHEN replacement IS NOT NULL THEN 'superseded'
 WHEN EXISTS (SELECT 1 FROM peer_state x WHERE x.subject=peer_state.subject
 AND x.predicate=peer_state.predicate AND x.value<>peer_state.value AND x.replacement IS NULL)
 OR EXISTS(SELECT 1 FROM recognition_eligible f WHERE f.id=peer_state.subject
 AND f.predicate=peer_state.predicate AND length(f.value)=10 AND f.value<>peer_state.value)
 THEN 'disputed'
 WHEN support>=3 THEN 'well_supported' WHEN support>=2 THEN 'corroborated' ELSE 'reported' END
 WHERE question=NEW.question;

 INSERT INTO recognition_candidates SELECT * FROM recognition_rules WHERE question=NEW.question;
 INSERT INTO recognition_candidates SELECT * FROM recognition_area WHERE question=NEW.question;
 INSERT OR IGNORE INTO recognition_candidates SELECT * FROM peer_credit WHERE question=NEW.question AND rule IN ('finding','correction');
 INSERT OR IGNORE INTO recognition_candidates SELECT * FROM peer_credit WHERE question=NEW.question AND rule IN ('corroboration','challenge','reuse');
 -- A third account changes the evidence level too. Reward the next
 -- qualifying corroborator exactly once, keeping the first slot stable.
 INSERT OR IGNORE INTO recognition_candidates
 SELECT 'third:'||s.subject||':'||s.predicate,s.item,s.item,s.person,s.question,'corroboration',5,s.seq
 FROM peer_support s JOIN recognition_candidates c ON c.item=s.item
 WHERE s.question=NEW.question AND c.slot='check:'||s.subject||':'||s.predicate
 AND EXISTS (SELECT 1 FROM recognition_candidates prior JOIN peer_support p ON p.item=prior.item
 WHERE prior.slot=c.slot AND p.value=s.value AND (prior.priority,prior.item)<(c.priority,c.item));
 INSERT OR IGNORE INTO recognition_candidates SELECT * FROM recognition_reuse WHERE question=NEW.question AND NOT EXISTS
 (SELECT 1 FROM peer_state p WHERE p.item=recognition_reuse.via AND p.corrects IS NOT NULL);
 INSERT OR IGNORE INTO recognition_candidates
 SELECT 'identity:'||source||':vessel',id,id,person,question,'identification',25,seq
 FROM peer_pairs WHERE question=NEW.question;
 INSERT OR IGNORE INTO recognition_candidates
 SELECT 'area:'||question||':'||lower(town),anchor,id,finder,question,'area',15,first_seq
 FROM peer_pairs WHERE question=NEW.question;
 DELETE FROM recognition_candidates WHERE rule='source' AND question=NEW.question
 AND item IN (SELECT x.item FROM recognition_candidates x WHERE x.rule='area' AND x.question=NEW.question
 AND NOT EXISTS(SELECT 1 FROM recognition_candidates y WHERE y.slot=x.slot AND (y.priority,y.item,y.via)<(x.priority,x.item,x.via)));
 INSERT OR IGNORE INTO recognition_dirty SELECT slot FROM recognition_candidates WHERE question=NEW.question;

 DELETE FROM recognition_awards WHERE slot IN (SELECT slot FROM recognition_dirty)
 AND NOT EXISTS(SELECT 1 FROM recognition_winners w WHERE w.slot=recognition_awards.slot
 AND w.item=recognition_awards.item AND w.via=recognition_awards.via
 AND w.rule=recognition_awards.rule AND w.points=recognition_awards.points);
 INSERT OR IGNORE INTO recognition_awards(slot,item,via,person,rule,points,version)
 SELECT slot,item,via,person,rule,points,2 FROM recognition_winners;
 DELETE FROM recognition_dirty;
 DELETE FROM recognition_refresh WHERE rowid=NEW.rowid;
END;

-- Reapplying the migration should leave the ledger unchanged.
INSERT INTO recognition_refresh SELECT DISTINCT question,'evidence' FROM recognition_entries
 WHERE NOT EXISTS(SELECT 1 FROM recognition_version WHERE version=2);
INSERT OR IGNORE INTO recognition_version VALUES(2);

CREATE VIEW IF NOT EXISTS peer_public AS
 SELECT s.*,CASE WHEN s.matched=0 THEN 'unmatched'
 WHEN s.counted=1 THEN 'counted'
 WHEN p.family IS NULL THEN 'unclassified_publisher'
 WHEN EXISTS(SELECT 1 FROM peer_support x WHERE x.subject=s.subject AND x.predicate=s.predicate AND x.person=e.person) THEN 'same_contributor'
 WHEN EXISTS(SELECT 1 FROM peer_support x WHERE x.subject=s.subject AND x.predicate=s.predicate AND x.family=p.family) THEN 'same_publisher'
 ELSE 'overlapping_text' END countReason
 FROM peer_state s JOIN recognition_entries e ON e.id=s.item LEFT JOIN peer_checks p ON p.item=s.item;

CREATE VIEW IF NOT EXISTS community_feed AS
 SELECT f.id,f.person,f.subject,f.question,f.kind,f.predicate,f.value,f.citation,f.source,f.basis,f.origin,
 f.revision,f.verdict,f.reason,f.corrected,
 -- Early local notebooks did not project correction dates. Resolve them
 -- from live public rows so withdrawal also removes the comparison.
 (SELECT old.value FROM recognition_entries old WHERE old.id=f.corrected) previous_value,
 (SELECT b.value FROM recognition_current d JOIN recognition_entries b ON b.id=d.replacement WHERE d.item=f.id) new_value,
 f.seq,f.published,f.handle,
 f.byline,f.trip,f.vessel,f.area,f.points,f.rules,
 CASE WHEN p.replacement IS NOT NULL THEN 'corrected'
 WHEN p.status='disputed' THEN 'disputed'
 WHEN p.status IN ('corroborated','well_supported') THEN 'published'
 ELSE f.status END status,
 CASE WHEN p.corrects IS NOT NULL THEN 'correction'
 WHEN p.counted=1 AND f.rules='challenge' THEN 'challenge'
 WHEN p.counted=1 AND f.rules='corroboration' THEN 'corroboration'
 WHEN p.counted=1 AND f.rules='finding' AND f.type='extension' THEN 'discovery'
 WHEN instr(f.rules,'area')>0 THEN 'discovery'
 ELSE f.type END type,
 p.matched,p.counted,p.countReason,p.support,p.status AS confidence,p.corrects AS peerFix,
 p.replacement AS peerReplacement,prior.value AS previousDate,x.value AS newDate
 FROM recognition_feed f LEFT JOIN peer_public p ON p.item=f.id
 LEFT JOIN recognition_entries prior ON prior.id=p.corrects
 LEFT JOIN recognition_entries x ON x.id=p.replacement;
CREATE TABLE IF NOT EXISTS peer_leases(
 task TEXT PRIMARY KEY REFERENCES coast_tasks, subject TEXT NOT NULL, predicate TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS peer_lease_target ON peer_leases(subject,predicate);
