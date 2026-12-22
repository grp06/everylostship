# Research credit

Publishing an area investigation gives the contributor a byline and links to the work. Someone can earn points working alone. A second person can add evidence, disagree or ask a question without taking credit away from the first researcher.

The research notebook owns the evidence. The community API describes currently public contributions, how they were assessed and which awards are active. Only verified accounts qualify for points. Private drafts and anonymous coverage attempts never create public profiles. The legacy expedition board and logbook XP are separate measures. Don't add those balances to community points.

## What earns credit

| Contribution | Points in version 1 | Limit |
| --- | ---: | --- |
| Matched observation or checked source | 2 | Once per document, with a check for copied passages |
| Documented finding | 5 | Once per field on an observation, including self-corrections |
| Independent supporting record | 5 | Once per field, different contributors and sources |
| Comparison of distinct records | 5 | Once per observation |
| Reviewed correction by a different author | 10 | Replaces the award for that field |
| Evidence used by another contributor | 2 | Once per observation, when a separate qualifying finding uses the evidence |
| Reviewed incident area | 15 | First qualifying town per question, in place of the source award |
| Reviewed vessel identification | 25 | Once per pair of records |

For example, a collision date and a sinking date can both earn credit. Two URLs reporting the same sinking date may rely on one report. A raw date or an archive pointer gets a byline immediately and waits for evidence review. The older passage-matching path can award documented work automatically. A text match means the passage was found. Even a reviewed claim can be wrong.

The first eligible publication wins a contested award. Private creation time cannot outrank publication on new claims. On migration, preexisting visible contributions use creation time where the publication history is incomplete. A verified correction takes priority. Repeating a submission or withdrawing and resharing it cannot accumulate points. Labels such as correction, challenge and disputed describe a contribution or its evidence. They are separate from a person's score.

## Review workflow

In the private operator dashboard, select **Waiting for first credit** for one pending citation per verified researcher who has never earned points, oldest first. **Awaiting review** shows the wider queue. Open the original source and research record before deciding. Check event type, vessel, date, place and whether sources share an underlying account. A later sighting of debris, a publication date and a sinking are different events.

* **Support** records what was checked. Use independent record only if the sources justify that conclusion. A town mention alone cannot place a wreck.
* **Supersede** selects another live reading of the same field. The original remains in history. The next agent sees the reviewed correction and the number of competing values.
* **Decline** removes the unsupported award. Declined or superseded answers stop satisfying assignments. A separate moderation hold removes material from public display.
* **Reopen** revisits a previous decision. Decisions and awards have separate append-only histories. A reversal undoes the earlier award. There is no additional penalty for making an honest mistake.

A reviewer's own submissions cannot be adjudicated by that reviewer. Withdrawing either side of a correction removes the associated bonus. If the original is withdrawn, the other citation can be assessed on its own. An award for the original document can survive a correction to a date. A correction by itself does not earn the original author a reuse bonus.

## HTTP interface

All community reads return JSON. Collections return `items` and `nextCursor`. Pass a non-null cursor unchanged as `cursor` and preserve the filters. Pages are live and may change between requests. The private rehearsal host still requires an invited session for public reads.

| Route under `/api/community/` | Contents |
| --- | --- |
| `GET activity` | Contributions, filters by `type`, `researcher` and `area` |
| `GET profile/{handle}` | Public alias, areas, milestones, active totals and review counts |
| `GET profile/{handle}/contributions` | Current shared history |
| `GET contribution/{id}` | Evidence, award reasons and visible decision history |
| `GET leaderboard` | Active points and a featured item per person, optional `category` |
| `GET me` | Signed-in profile, recent decisions, unread count and next actions |
| `GET me/notifications` | Live responses with a link back to the original |
| `GET me/ledger` | Private award and reversal history including rule versions |
| `POST me/notifications/read` | Same-origin JSON `{"through":"n123"}` using a returned notification ID |

Owner reads require a Google browser session. A scoped research key cannot examine the owner's private history or issue reviews. Withdrawing a source removes the dependent live public links and responses. An owner can still see the amount and reason for a reversal without a link to hidden material.

The rehearsal Worker gates `/api/ops/review` on the operator session. GET returns valid reasons and current revisions. Use `?first=1` with `after` for first credit, `?history=1` with `before` for past decisions, or `before` for the general queue. POST accepts `item`, `revision`, `verdict`, `reason` and a `replacement` ID only for supersession. A repeat of the same current decision returns the same receipt. Refresh after a 409. The API never accepts a point amount.

## Database and verification

Apply [recognition.sql](worker/recognition.sql) after the archive migration on the writable research database. The staging migration runner checks the previous files and applies pending migrations in order. Back up first. Avoid changing historical migration files. Reviews, eligibility changes and publication edits cause SQLite to update affected awards and append reversals inside the write transaction. The private ledger contains account and contribution identifiers. Keep it out of public exports.

The following audit should return zero rows after each write, including a withdrawal or a repeated migration.

```sql
SELECT person, item, rule, sum(amount) AS difference
FROM (
  SELECT person, item, rule, delta AS amount FROM recognition_ledger
  UNION ALL
  SELECT person, item, rule, -points FROM recognition_awards
)
GROUP BY person, item, rule
HAVING sum(amount) <> 0;
```

Run `node --test tests/recognition.test.js` for the policy tests, `npm run test:d1` for local Cloudflare parity and `node tests/review-ui.mjs` for the desktop and mobile operator flow with the browser dependencies from the [staging guide](ops/README.md). The tests use isolated data. They do not validate the historical accuracy of arbitrary sources or measure real contributor behavior.
