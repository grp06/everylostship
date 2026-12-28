-- A row with several anchors to the same record is one ship/source lookup.
-- Keep every mention and its version in the provenance tables.
INSERT INTO ship_source
SELECT r.ship,m.source,CASE WHEN length(e.row_date)=10 THEN e.row_date END,
  count(*),min(m.id),0
FROM reference r JOIN mention m ON m.note=r.note JOIN entry e ON e.ship=r.ship
WHERE r.scope='description'
GROUP BY r.ship,m.source;


-- Only day-precision dates qualify. Never group all ships from the same month.
INSERT INTO reading
SELECT NULL,key_for('group',s.key,x.day),s.id,x.day,count(*),sum(x.links),s.title_key
FROM ship_source x JOIN source s ON s.id=x.source
WHERE s.kind='press' AND x.day IS NOT NULL AND s.confidence IN ('issue_citation','page_citation')
  AND s.title_key IS NOT NULL
GROUP BY s.id,x.day
HAVING count(*)>1 ORDER BY s.id,x.day;
INSERT INTO group_member
SELECT g.id,x.ship FROM reading g JOIN ship_source x ON x.source=g.source AND x.day=g.reported;

-- One dependency at the issue level for the dated trade list regardless of
-- whether a new edition or a second archive scan has been cited.
INSERT OR IGNORE INTO dependency
SELECT 'same-day-outlet',key_for('day',p.key,s.dated),s.id FROM source s JOIN publication p
 ON s.publication=p.id WHERE s.kind='press' AND length(s.dated)=10;
INSERT OR IGNORE INTO dependency
SELECT 'same-copy',c.key,m.source FROM address a JOIN mention m ON a.mention=m.id
 JOIN copy c ON c.id=a.copy WHERE c.provider<>'bibliography';
INSERT OR IGNORE INTO dependency
SELECT 'same-note',key_for('note',d.document,d.revision,n.anchor),m.source
FROM mention m JOIN note n ON n.id=m.note JOIN list_page d ON n.list=d.id WHERE n.items>1;

-- A reused locator on two different cited days or serials is an inspection lead.
-- A sequence is not necessarily a unique issue. Inserts do not alter the sources.
WITH conflicts AS (
 SELECT a.copy,a.locator FROM address a JOIN copy c ON c.id=a.copy
 JOIN mention m ON m.id=a.mention JOIN source s ON s.id=m.source
 WHERE c.provider='hathi' AND a.scope='sequence' AND s.kind='press'
 GROUP BY 1,2 HAVING count(DISTINCT s.dated)>1 OR count(DISTINCT s.number)>1
)
INSERT OR IGNORE INTO problem
SELECT a.mention,'multiple-issues','Different publication dates or numbers cite the same scan sequence. It may be a spread, a repeated locator or a transcription error.'
FROM conflicts x JOIN address a ON a.copy=x.copy AND a.locator=x.locator;
INSERT OR IGNORE INTO problem
SELECT m.id,'record-collision','Different publications or dates cite the same archive record.'
FROM address a JOIN mention m ON m.id=a.mention WHERE a.copy IN (
 SELECT a.copy FROM address a JOIN copy c ON a.copy=c.id
 JOIN mention m ON m.id=a.mention JOIN source s ON s.id=m.source
 WHERE c.provider IN ('trove','gale','papers-past','bna','loc') AND s.kind='press'
 GROUP BY a.copy HAVING count(DISTINCT s.dated)>1 OR count(DISTINCT s.publication)>1
);
UPDATE ship_source SET flags=1 WHERE EXISTS(
  SELECT 1 FROM reference r JOIN mention m ON m.note=r.note JOIN problem p ON p.mention=m.id
  WHERE r.ship=ship_source.ship AND m.source=ship_source.source
);
UPDATE ship_source SET flags=1 WHERE day IS NOT NULL AND EXISTS(
 SELECT 1 FROM source s WHERE s.id=ship_source.source AND s.kind='press' AND length(s.dated)=10 AND s.dated<ship_source.day
);

-- Reusable count tables pin query cost on the read path. 'copies' includes
-- volume-level references, access-limited catalogs and links yet to be checked.
WITH members AS (
 SELECT x.source,count(*) records,count(DISTINCT day) days,max(flags) flags
 FROM ship_source x GROUP BY source
), readings AS (SELECT source,count(*) n FROM reading GROUP BY source),
stats AS (
 SELECT m.source,count(DISTINCT m.note) notes,count(DISTINCT a.copy) copies,
   max(coalesce(p.mention IS NOT NULL,0)) conflict
 FROM mention m LEFT JOIN address a ON m.id=a.mention LEFT JOIN problem p ON p.mention=m.id
 GROUP BY m.source
)
INSERT INTO source_stats
SELECT s.id,coalesce(y.records,0),x.notes,coalesce(g.n,0),coalesce(y.days,0),
       max(x.conflict,coalesce(y.flags,0)),x.copies
FROM source s JOIN stats x ON x.source=s.id
 LEFT JOIN readings g ON g.source=s.id LEFT JOIN members y ON y.source=s.id;

WITH notes AS (
 SELECT r.ship,count(*) AS notes,sum(n.items) AS items,sum(r.occurrences) links
 FROM reference r JOIN note n ON r.note=n.id WHERE r.scope='description' GROUP BY r.ship
), more AS (
 SELECT r.ship,count(DISTINCT a.copy) copies,count(DISTINCT CASE WHEN c.provider='lrf' THEN c.document END) AS reports
 FROM reference r JOIN mention m ON m.note=r.note JOIN address a ON a.mention=m.id
 JOIN copy c ON a.copy=c.id WHERE r.scope='description' GROUP BY r.ship
), q AS (
 SELECT x.ship,count(*) sources,sum(s.kind='press') press,count(DISTINCT s.issued) issues,
    sum(length(s.dated)=10 AND s.kind='press') dated,sum(x.flags) alerts
 FROM ship_source x JOIN source s ON s.id=x.source GROUP BY x.ship
), groups AS (
 SELECT ship,count(*) AS n FROM group_member GROUP BY ship
)
INSERT INTO ship_stats
SELECT s.id,coalesce(n.links,0),coalesce(n.notes,0),coalesce(n.items,0),coalesce(q.sources,0),
 coalesce(q.press,0),coalesce(q.issues,0),coalesce(m.copies,0),coalesce(g.n,0),coalesce(q.dated,0),
 coalesce(m.reports,0),coalesce(q.alerts,0)
FROM ship s LEFT JOIN notes n ON n.ship=s.id LEFT JOIN q ON q.ship=s.id
 LEFT JOIN more m ON m.ship=s.id LEFT JOIN groups g ON g.ship=s.id;
