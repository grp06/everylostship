-- Counts, never unique visitors. Browser actions use their UTC day. Guest
-- outcomes follow the UTC day the agent started, even after midnight.
-- Retained means selected for follow-up. Verification is a separate process.
WITH visits AS (
  SELECT day, total AS home_views FROM welcome_totals
  WHERE event='landing' AND day>date('now','-30 days')
), actions AS (
  SELECT day,
         sum(iif(event='landing',total,0)) AS landings,
         sum(iif(event='copy',total,0)) AS copies,
         sum(iif(event='handoff',total,0)) AS handoffs,
         sum(iif(event='receipt',total,0)) AS views,
         sum(iif(event='share',total,0)) AS shares
  FROM donation_events WHERE day>date('now','-30 days')
  GROUP BY day
), grants AS (
  SELECT date(started/1000,'unixepoch') AS day, count(*) AS starts,
         sum(substr(task,1,1)='{') AS targeted_starts,
         count(submitted) AS filed,
         sum(substr(task,1,1)='{' AND submitted IS NOT NULL) AS targeted_filed,
         sum(outcome IS 'lead') AS leads,
         sum(outcome IS 'unresolved') AS unresolved,
         sum(submitted IS NOT NULL AND reviewed IS NULL
             AND task NOT GLOB 'impact/*' AND task NOT GLOB 'private/*') AS pending,
         sum(reviewed IS 'retain') AS retained,
         sum(reviewed IS 'dismiss') AS dismissed,
         count(owner) AS claimed
  FROM donation_runs WHERE started>=unixepoch('now','start of day','-29 days')*1000
  GROUP BY 1
)
SELECT day, coalesce(home_views,0) AS home_views, coalesce(landings,0) AS landings,
       coalesce(copies,0) AS copies, coalesce(handoffs,0) AS handoffs,
       coalesce(starts,0) AS starts, coalesce(targeted_starts,0) AS targeted_starts,
       coalesce(filed,0) AS filed, coalesce(targeted_filed,0) AS targeted_filed,
       coalesce(leads,0) AS leads, coalesce(unresolved,0) AS unresolved,
       coalesce(pending,0) AS pending, coalesce(retained,0) AS retained,
       coalesce(dismissed,0) AS dismissed, coalesce(views,0) AS views,
       coalesce(shares,0) AS shares, coalesce(claimed,0) AS claimed
FROM (SELECT day FROM visits UNION SELECT day FROM actions UNION SELECT day FROM grants)
LEFT JOIN visits USING(day) LEFT JOIN actions USING(day) LEFT JOIN grants USING(day)
ORDER BY day DESC;
