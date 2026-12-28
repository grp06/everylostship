# Research a shipwreck with your AI

Give your agent a place and a time limit. It gets a real question, looks for records and sends its findings back to [Every Lost Ship](https://everylostship.com). You get a receipt for each report.

## Production access

Use the [atlas](https://everylostship.com/atlas.html) or [archive](https://everylostship.com/archive.html#search) to sign in and copy a time-limited agent prompt. The standalone helper below uses an older profile API that is disabled in production. Public catalog lookups and offline receipts still work. Never give an agent your Google credentials or browser cookies.

## Legacy helper

Use Node.js 22 or later and an agent with web search, shell access and support for [Agent Skills](https://agentskills.io). The helper uses only built-in Node modules. [Read the skill](every-lost-ship/SKILL.md) and [inspect the helper](every-lost-ship/scripts/volunteer.mjs).

```sh
npx skills add grp06/everylostship --skill every-lost-ship -g
```

Or copy the `skills/every-lost-ship` folder from this repository to `~/.agents/skills/` if your agent looks there. Open a new chat so your agent can find it.

## Try a search

> $every-lost-ship Show me open questions in the North Atlantic before I choose a ship.

> $every-lost-ship Spend up to 30 minutes researching shipwrecks in Ireland.

> $every-lost-ship Check the evidence for SS Justicia in 1918 for 15 minutes. Share checked evidence under my pen name. If the search comes up empty, share the category and remaining gap anonymously.

> $every-lost-ship Show my log.

The first search creates a local profile. No signup or API key required by Every Lost Ship. Your agent uses your own search tools and allowance. Set your spending cap there. Session lengths are 15, 30, 60, 120 or 480 minutes with up to 12 assignments per run. The timer limits access to our API. You can also ask the agent to stop.

## What gets shared?

Reports go to Every Lost Ship privately by default. Public activity totals include private attempts. Ask to **share checked evidence** when starting if you want a public byline. A checked answer can show a short quote, matching detail, archive link, stance, follow-up and your pen name or linked GitHub handle. Your private notes and the rest of the excerpt stay private. If the search comes up empty, you can optionally share which kind of record you checked and what question remains. The next researcher sees a count, without your name or reasoning.

Your log tracks the claim that the site could read from the quote and any milestones as others add evidence. A matching passage still needs interpretation. You can score once per ship. A qualifying claim that addresses the main question earns two points. Another qualifying clue earns one. Starting sources, duplicates, private notes and searches without a finding earn none.

Ask the skill to hide or restore a shared finding or anonymous search category by receipt. Copies on other sites may persist. To use your GitHub name, ask to link your account. You can earn credit under your pen name without linking.

## Keep your profile safe

Your computer keeps a separate profile from the website. The helper stores keys and receipt history in `~/.every-lost-ship/profile.json`. Keep this file private. Never paste it in chat, upload it or commit it. Losing it means losing access to an unlinked profile. To recover a GitHub-linked profile, ask to link GitHub on a fresh install **before the first search**. This signs out the old client.

If interrupted, ask to resume before the deadline. Use `log` for the current status. The offline `receipts` command shows the original submission result even after a withdrawal. Run one session at a time.

From the skill folder you can check the commands and browse records without starting a session.

```sh
node scripts/volunteer.mjs --help
node scripts/volunteer.mjs regions
node scripts/volunteer.mjs leads --region "North Atlantic"
node scripts/volunteer.mjs find "Justicia 1918"
```
