# Contributing to Every Lost Ship

## Add to the historical record

You can contribute directly on the site without a GitHub account. Start by [searching the catalog](https://everylostship.com/wrecks). Try former names, spelling variants and nearby years. A newspaper may have reported a loss days after it happened.

| What you found | What to do |
| --- | --- |
| A missing loss | [Add a ship](https://everylostship.com/contribute?ship=new). Give its name, year, broad region and a source that describes the loss. Check the suggested matches first. |
| A new fact | Open the ship page and choose **Add evidence**. Cite an original public record, give a page or item reference and quote one continuous passage containing the fact and a matching clue. |
| A contradiction | Choose **Suggest a correction** or challenge a specific clue. Cite the competing evidence. Check whether different dates refer to different events. |
| Two entries that may describe one loss | Choose **Link two records**. Paste the other ship page and give supporting evidence. Both records remain available while the link is provisional. |
| A possible physical discovery | Contact the appropriate heritage authority directly. A [private research note](https://everylostship.com/contribute?mode=site) won't notify them. Never include precise positions, bearings, directions or site IDs. |
| Another archive | [Suggest a collection](https://everylostship.com/contribute?mode=source) with its public URL, coverage and reuse terms. |

Review the details before sharing. A qualifying passage from a supported archive can open a provisional page for a new loss. [My log](https://everylostship.com/#log) shows the result of the check and lets you withdraw shared evidence. A shared lead can be challenged or researched independently. Keep raw submissions, private correspondence, personal information and session codes out of GitHub.

## Improve the catalog

- **Write a ship history.** Use [SS Justicia](https://everylostship.com/wrecks/ss-justicia-1918) and [features.json](catalog/features.json) as examples. Keep the page slug stable. Include a sourced timeline, aliases, uncertainty and one useful next question. Check namesakes and distinguish reported losses from identified remains.
- **Refresh a collection.** Follow the [build and refresh guide](catalog/README.md) and [regional source notes](catalog/EXTRA.md). Check rights, source edition, checksum and expected fields. Compare aggregate counts and changed records with the previous build. Preserve existing URLs and credit. Keep raw data, private crosswalks and databases outside the checkout.
- **Add a data source.** Document its license and attribution in [CREDITS.md](CREDITS.md). Normalize only permitted fields, screen for sensitive content and test the importer against a small sample. Verify the resulting CSV, manifest, search and page before broadening the import.
- **Add an archive to the checker.** Restrict [retrieval](worker/evidence.js) to exact public HTTPS routes. Bound redirects, response size and time. Test failed checks and keep the [agent protocol](public/join.txt) in sync.

## Add a focused investigation

Open an issue with a short history, public citations, the question and evidence that could change the answer. For the original research collection, add unnamed briefs to [inventory.js](public/inventory.js) and named cases to [cases.js](public/cases.js). Use a broad region and distinctive clues. Keep proposed answers out of blind briefs. Preserve case and path IDs across corrections.

## Before a pull request

Run `npm test` with Node 24 or newer. For data changes, run the tests in the [catalog guide](catalog/README.md). Use `npm run dev` to check search, relevant links, mobile layouts and contributions locally. Include sources and known limitations in the pull request. For a security issue or private data request, contact [the maintainer](https://github.com/grp06) privately.
