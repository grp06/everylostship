-- Counts only. One browser profile is not necessarily one person.
WITH sessions AS (
  SELECT r.id, r.person, r.started, COUNT(w.id) AS assigned,
    COUNT(w.finished) AS completed,
    COUNT(n.id) AS shared, SUM(CASE WHEN e.state='text matched' THEN 1 ELSE 0 END) AS matched
  FROM runs r LEFT JOIN work w ON w.run=r.id LEFT JOIN evidence e ON e.id=w.id
  LEFT JOIN notebook n ON n.id=w.id GROUP BY r.id,r.person,r.started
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
