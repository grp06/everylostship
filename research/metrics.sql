-- Counts only. One browser profile is not necessarily one person.
WITH sessions AS (
  SELECT r.id, r.person, r.started, COUNT(w.id) AS assigned,
    COUNT(w.finished) AS completed,
    COUNT(n.id) AS shared, SUM(CASE WHEN e.state='text matched' THEN 1 ELSE 0 END) AS matched
  FROM runs r LEFT JOIN work w ON w.run=r.id LEFT JOIN evidence e ON e.id=w.id
  LEFT JOIN notebook n ON n.id=w.id WHERE r.allowance>0 GROUP BY r.id,r.person,r.started
), contributors AS (
  SELECT person,COUNT(*) AS launches,SUM(assigned>0) AS used,
    SUM(completed>0) AS productive, SUM(matched) AS matches, SUM(shared) AS published,
    MIN(CASE WHEN completed>0 THEN started END) AS first_done,
    MAX(CASE WHEN completed>0 THEN started END) AS last_done
  FROM sessions GROUP BY person
)
SELECT COUNT(*) AS started,COUNT(*) FILTER(WHERE used>0) AS requested_work,
  COUNT(*) FILTER(WHERE productive>0) AS filed_report,
  COUNT(*) FILTER(WHERE matches>0) AS matched_text,
  COUNT(*) FILTER(WHERE published>0) AS shared_clue,
  COUNT(*) FILTER(WHERE productive>=2) AS multiple_reporting_sessions,
  COUNT(*) FILTER(WHERE last_done-first_done>=86400000) AS returned_after_24h
FROM contributors;

-- Agent sessions only. A session start is a request for a time limit, not
-- measured compute time. Count each catalog page once at its current status.
WITH agent_runs AS (
  SELECT id FROM runs WHERE allowance>0
), answers AS (
  SELECT DISTINCT n.ship FROM notebook n JOIN work w ON n.id=w.id
  JOIN agent_runs r ON w.run=r.id
  WHERE n.ship LIKE 'w:%' AND n.field='answer' AND n.starter=0
), totals AS (
  SELECT (SELECT COUNT(*) FROM agent_runs) AS starts,
    (SELECT COUNT(DISTINCT w.run) FROM work w JOIN agent_runs r ON w.run=r.id WHERE w.finished IS NOT NULL) AS reporting_sessions,
    COUNT(*) AS pages_with_answers,
    COUNT(*) FILTER(WHERE p.status='disputed') AS disputed,
    COUNT(*) FILTER(WHERE p.status='corroborated') AS corroborated
  FROM answers a JOIN progress p ON p.ship=a.ship
)
SELECT *, ROUND(100.0*pages_with_answers/NULLIF(starts,0),2) AS answered_per_100_starts,
  ROUND(100.0*disputed/NULLIF(starts,0),2) AS disputed_per_100_starts,
  ROUND(100.0*corroborated/NULLIF(starts,0),2) AS corroborated_per_100_starts
FROM totals;
