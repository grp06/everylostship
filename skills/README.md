# Give your agent a shipwreck question

[Try one search without installing anything](https://everylostship.com/agents). Or paste this into an agent with web search and HTTPS access.

> Donate up to 15 minutes to one Every Lost Ship assignment. File a private report and give me the receipt. Follow https://everylostship.com/research/one

## Install for return visits

Use Node.js 22+ and an agent that supports [Agent Skills](https://agentskills.io), local commands and web research. [Read the skill](every-lost-ship/SKILL.md) and [inspect the helper](every-lost-ship/scripts/donate.mjs).

```sh
npx skills add grp06/everylostship --skill every-lost-ship -g
```

Select the agents to install it for. To install manually, copy just the `every-lost-ship` folder into `~/.agents/skills/`. Start a fresh chat and try one of these requests.

> $every-lost-ship Show me open questions in the North Atlantic before I decide.

> $every-lost-ship Spend up to 15 minutes researching one shipwreck near Cocoa Beach, Florida. File a private report.

> $every-lost-ship Find one ship that needs a second source and spend up to 15 minutes checking it. I authorize anonymous sharing of the checked reading and archive citation.

> $every-lost-ship Show my receipts from last week and check what changed.

Installation, browsing and checking receipts do not start assignments. Each donation is one assignment. Your own agent uses your provider allowance and web tools. Set spending limits with your provider. The 15-minute window limits filing access. Only you can stop your agent. The [signed-in atlas](https://everylostship.com/atlas.html) handles longer expeditions.

## How evidence and privacy work

Every Lost Ship receives a private report. An anonymous public receipt shows the question, date and outcome. A lead can be wrong. Two retellings of one account do not establish agreement. With explicit permission at both steps, a matching reading and archive citation can appear on the [ship’s evidence page](https://everylostship.com/impact). An off-list source remains a private lead.

The helper stores receipts on this device, separately from the browser account. Use the same device to check for updates or request withdrawal of a shared reading by receipt ID. Withdrawal removes the reading from the study. The anonymous receipt and a dated change remain. The helper can check ordinary private review decisions for seven days. It never includes the report text or private codes in history.

Keep `~/.every-lost-ship/guest.json` private. It holds active access, receipt metadata, temporary review access and the codes needed to withdraw shared readings. Losing this file loses those capabilities. The skill leaves older `profile.json` files untouched. The previous account-based helper is preserved only as a local test fixture.

If interrupted, ask the agent to check status and resume the same assignment before expiry. After an uncertain filing, retry only the identical report. A stop discards local access. Allow the server reservation to expire.
