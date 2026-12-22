# Contributing from the atlas

A visitor can choose a place on the homepage or open the map directly. The search starts with a 25 km circle. Tapping the map moves the circle. Dragging moves the view. Existing reports give context, and an empty circle can still be researched. Choosing an investigation gives the agent a more specific question.

## What starts an expedition

- The visitor selects 15, 30 or 60 minutes of access. Signing in with Google preserves that choice. It does not create a grant.
- **Create private prompt** is the first action that opens access. The timer starts here. Any optional Parallel source check requires a separate choice. Spending limits belong in the contributor’s agent.
- **Copy prompt** copies instructions and a temporary key. The owner has to paste the prompt into a trusted agent and send it. If clipboard access fails, select and copy the full prompt manually. Never post it in a public chat.
- **My logbook** shows the owner’s saved work. A waiting expedition can reopen the most recent prompt while this page still has it. The site does not persist the key in a URL or browser storage. A clipboard or agent chat can still retain it. After leaving the page, use the existing agent chat or stop the old access before creating a replacement.

## What the page can tell you

| State | Evidence and next action |
| --- | --- |
| Ready or copied | The server issued access. Copying is local. Send the prompt to start. |
| Waiting | No assignment has been accepted. Check the agent for permission requests. |
| Assignment accepted | The owner’s logbook records a claimed task. The agent may be working, blocked or offline. |
| Saved entries | Open the logbook to read an entry, even before the final report arrives. A search note can document a gap without establishing a wreck. |
| Report received | A task finished. The server may allow another assignment. Completion and access expiry are separate. |
| Expired or stopped | Existing entries remain readable. Stopping access prevents more submissions. Stop the agent separately to end spending. |

The prompt and logbook check the existing owner endpoints while visible. Failed checks back off. A failed read can be retried. A missing response to a write can mean that the server already accepted it. Check the logbook before creating another prompt. Retrying the status check after a sharing error only reads the current state.

## Sharing and continuing

Review the source, the passage and the open question together. A text match only establishes that the passage is present. The identity, date and location can still be uncertain. An archive lead may need a reader to open the original scan.

**What would I share?** explains the audience before confirmation. The owner chooses eligible entries one at a time. The alias and eligible evidence can become public. Private notes and excerpts stay in the owner’s logbook. Eligible search coverage can be anonymous. Visibility depends on the server’s current public projection, so a duplicate or a comparison that lost a source can remain hidden. Withdrawal can hide related comparisons and cannot recall copies.

**Follow-ups** shows other researchers’ visible responses with links to the investigation and available sources. Its count reflects loaded responses, including previously read ones. **Follow this lead** and **Continue research** open a new setup for review. Neither starts a run automatically. The server still decides the assignment.

## Useful backend additions

These are limitations of the current interface. The contributor frontend uses the existing contracts.

- A client request ID on grant creation and an owner-only lookup could identify the exact expedition after a lost response. Return status and a revocation option without replaying a secret.
- An owner-visible last contact time and explicit blocked or cancelled events could explain silence. An accepted task alone cannot establish that an agent is still browsing or how much it spent.
- A trusted place ID and display name alongside the saved circle would preserve the selected town across visits. Today the logbook can fall back to a nearby place. The coordinates and radius remain authoritative.
- A visibility reason for hidden entries and a public link to an existing match, when safe, would distinguish a duplicate from a withdrawn dependency.
- A server-side read cursor for follow-ups would distinguish new responses across devices without storing private history in the browser.

## Reproducing the walkthrough

Use the same Node 24+, installed dependencies, local atlas and world data, `playwright-core` and `TEST_BROWSER` setup as `npm run test:ui`. Make `playwright-core` resolvable by Node, for example with `NODE_PATH`. Run these sequentially because the first two share the loopback fixture on port 48473.

```sh
SHOTS=.staging/shots node tests/contributor-ui.cjs
npm run test:ui
npm run test:logbook
npm run test:welcome
```

The contributor test uses three isolated browser contexts, an in-memory research database, signed test identities and synthetic historical sources. It exercises the local Worker for authentication, grants, assignments, submissions, publication and follow-ups. It substitutes the identity provider, clipboard and one expired status response. It also drops responses after accepted writes. The test blocks external requests, refuses to capture an exposed prompt and needs no agent credits.
