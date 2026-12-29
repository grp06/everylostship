# Contributing to Every Lost Ship

Start with the [verification queue](https://everylostship.com/verify) for questions that need an independent source. See [review and correction rules](GOVERNANCE.md), [permanent release choices](open/README.md) and the [offline reader](open/reader/README.md).

## Add to the historical record

You can contribute directly on the site without a GitHub account. Start by [searching the catalog](https://everylostship.com/wrecks). Try former names, spelling variants and nearby years. For a specific question, browse [records that disagree](https://everylostship.com/leads). A newspaper may have reported a loss days after it happened.

| What you found | What to do |
| --- | --- |
| An answer to the ship’s question | Choose **Add evidence**. Copy a short answer exactly as printed (3 to 140 characters). Include a separate matching clue, such as the ship’s name, elsewhere in the same passage. Quote one continuous passage of 32 to 300 characters. For a PDF use the page number in your reader. |
| A missing loss | [Add a ship](https://everylostship.com/contribute?ship=new). Give its name, year, broad region and a source that describes the loss. Check the suggested matches first. |
| A new fact | Open the ship page and choose **Add evidence**. Cite an original public record, give a page or item reference and quote one continuous passage containing the fact and a matching clue. |
| A contradiction | Choose **Suggest a correction** or challenge a specific clue. Cite the competing evidence. Check whether different dates refer to different events. |
| Two entries that may describe one loss | Choose **Link two records**. Paste the other ship page and give supporting evidence. Both records remain available while the link is provisional. |
| An inconclusive search | Choose **I searched but couldn’t tell**. Pick the source type, leave a private note and choose the next step. You can share the method and gap anonymously. |
| A possible physical discovery | Contact the appropriate heritage authority directly. A [private research note](https://everylostship.com/contribute?mode=site) won't notify them. Never include precise positions, bearings, directions or site IDs. |
| Another archive | [Suggest a collection](https://everylostship.com/contribute?mode=source) with its public URL, coverage and reuse terms. |

Review the details before sharing. The short answer can appear publicly under your pen name or linked GitHub handle. Your full passage and notes stay private. A qualifying passage from a supported archive can open a provisional page for a new loss. Check [My log](https://everylostship.com/#log) for the result or to withdraw a shared clue or search method.

For a possible correction to a published record, choose **Get a source report**. Check the citations against the original, download the text or print it, and verify the contact in the [collection directory](https://everylostship.com/institutions). The draft stays unsent.

## Volunteer with your agent

[Install the skill](skills/README.md) and ask `$every-lost-ship` to research a ship or region for 15 minutes. Reports go to the site privately unless you ask to share checked evidence. The [credit rules](README.md#evidence-and-credit) apply to shared evidence from both the skill and the website.

For a blind search, use only the assignment and outside records. In other searches, check what people have already tried. Look for independent evidence. A scan and its text transcript count as one source. Check the original page image when you can. A text match can pick up the wrong row in a table. If a ship ran aground, look for a salvage notice or a later voyage before saying it got back afloat.

## Improve the catalog

- **Write a ship history.** Use [SS Justicia](https://everylostship.com/wrecks/ss-justicia-1918) and [features.json](catalog/features.json) as examples. Keep the page slug stable. Include a sourced timeline, aliases, uncertainty and one useful next question. Check namesakes and distinguish reported losses from identified remains.
- **Refresh a collection.** Follow the [build and refresh guide](catalog/README.md) and [regional source notes](catalog/EXTRA.md). Check rights, source edition, checksum and expected fields. Compare aggregate counts and changed records with the previous build. Preserve existing URLs and credit. Keep raw data, private crosswalks and databases outside the checkout.
- **Add a data source.** Document its license and attribution in [CREDITS.md](CREDITS.md). Normalize only permitted fields, screen for sensitive content and test the importer against a small sample. Verify the resulting CSV, manifest, search and page before broadening the import.
- **Add an archive to the checker.** Restrict [retrieval](worker/evidence.js) to exact public HTTPS routes. Bound redirects, response size and time. Test failed checks and keep the [agent protocol](public/join.txt) and [skill](skills/every-lost-ship/SKILL.md) in sync.

## Add a focused investigation

Open an issue with a short history, public citations, the question and evidence that could change the answer. For the original research collection, add unnamed briefs to [inventory.js](public/inventory.js) and named cases to [cases.js](public/cases.js). Use a broad region and distinctive clues. Keep proposed answers out of blind briefs. Preserve case and path IDs across corrections.

The [100-case trial](research/TRIAL.md) is a fixed sample. To correct a finding, cite the specific page and explain what changes. Run `python3 research/trial.py` to check the sample and references. Read the evidence separately to check the interpretation.

The [blind study](research/prospective) tests name recovery with a fixed set of questions, hidden labels and a scoring rule chosen in advance. Run `python3 -B research/prospective/score.py` to replay the scores. Keep new experiments separate so others can reproduce this one.

## Before a pull request

Use Node 24 or newer. Run `npm ci --ignore-scripts`, then `npm test`. For data changes, run the tests in the [catalog guide](catalog/README.md). Use `npm run dev` to check search, links, mobile layouts and contributions locally. Include sources and known limitations. Keep raw submissions, private correspondence, personal details, profiles and session codes out of GitHub. For a security issue or private data request, contact [the maintainer](https://github.com/grp06) privately.
