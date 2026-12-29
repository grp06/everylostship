-- Daily activity, not unique people. Outcomes follow the UTC grant cohort.
-- Unfinished grants expire from storage after 30 days.
WITH funnel AS (
 SELECT date(started/1000,'unixepoch') AS day, count(*) AS starts,
        count(submitted) AS filed, sum(outcome IS 'lead') AS leads,
        sum(outcome IS 'unresolved') AS unresolved, count(owner) AS claimed,
        sum(reviewed IS 'retain') AS retained
 FROM donation_runs GROUP BY 1
), visits AS (
 SELECT day, sum(iif(event='landing',total,0)) AS landings,
        sum(iif(event='copy',total,0)) AS copies,
        sum(iif(event='receipt',total,0)) AS views,
        sum(iif(event='share',total,0)) AS shares
 FROM donation_events GROUP BY day
)
SELECT * FROM (SELECT day FROM funnel UNION SELECT day FROM visits)
LEFT JOIN visits USING(day) LEFT JOIN funnel USING(day)
WHERE day>date('now','-30 days') ORDER BY day DESC;
