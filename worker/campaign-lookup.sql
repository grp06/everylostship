-- Migration 18. A LEFT JOIN to a view that contains another LEFT JOIN
-- materializes every verified identity for each brief and credit refresh.
-- Identical membership for either (or both) sign-in paths. Keep the people
-- table searchable by id, and consult only the matching account.
DROP VIEW IF EXISTS verified_people;
CREATE VIEW verified_people AS
 SELECT p.id FROM people p
 WHERE p.github_id IS NOT NULL OR EXISTS(SELECT 1 FROM google_accounts g WHERE g.person=p.id);
