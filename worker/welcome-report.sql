-- Operator query. Session outcomes are grouped by the UTC day access was issued.
WITH submissions AS (
 SELECT task FROM coast_notes WHERE kind != 'attempt'
 UNION SELECT task FROM research_items
 UNION SELECT task FROM identity_readings
), posted AS (
 SELECT DISTINCT t.run FROM submissions s JOIN coast_tasks t ON s.task=t.id
), published AS (
 SELECT DISTINCT h.run FROM shared_investigations s JOIN investigation_handles h ON s.id=h.handle
), outcomes AS (
 SELECT date(r.started/1000,'unixepoch') AS day,count(*) AS grants,
 count(p.run) AS submitted,count(v.run) AS currently_public
 FROM expedition_scope a JOIN runs r ON a.run=r.id
 LEFT JOIN posted p ON p.run=r.id LEFT JOIN published v ON v.run=r.id
 GROUP BY day
), totals AS (
 SELECT day,event,total FROM welcome_totals
 UNION ALL SELECT day,'grants',grants FROM outcomes
 UNION ALL SELECT day,'submitted',submitted FROM outcomes
 UNION ALL SELECT day,'currently_public',currently_public FROM outcomes
)
SELECT day,event,total FROM totals ORDER BY day DESC,event;
