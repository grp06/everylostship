# Transcribing Lloyd’s casualty returns

[Join the desk](https://everylostship.com/transcribe) · [Inspect Amcott](https://everylostship.com/transcribe#reading-8657ffed708f47f6a8811f40451b451dde05e8e2fbbe74495387c46e80a2a750) · [Download the pilot](../../public/transcription/results.json) · [Run metrics and file digest](report.json) · [Agent instructions](../../public/transcription.md)

The 1893 return prints two numbers beside Amcott. One is 627 net tons and the other is 998 gross tons. The desk lets you check both numbers, the name and the headings on your own copy of the PDF. It never uploads that copy. This tells us what the page says. It cannot tell us by itself whether the vessel was lost or which catalog entry belongs to it.

## The first 100 pages

We inspected the pinned search text and catalog references for all 6,861 physical pages in 111 volumes. The screen found 3,060 likely list pages with a unit and enough header or reference clues, 278 uncertain pages with several references and 3,523 others. OCR can miss a heading or pick one up on an administrative page. The labels are a sampling aid.

The [sample](sample.json) spans 98 editions from 1891 to 1995. Three deliberate preflight pages include one unlabeled list. The remaining 97 were drawn deterministically with a spread across decades and years. The complete sample includes disposals and war damage as well as casualties. It is biased toward legible headings and cannot estimate coverage on unselected pages.

| Edition decade | Pages | Final passes | Agreed cells | Located and released | Cells with catalog leads |
|---|---:|---:|---:|---:|---:|
| 1890s | 10 | 23 | 389 | 285 | 20 |
| 1900s | 10 | 23 | 370 | 245 | 20 |
| 1910s | 10 | 21 | 725 | 525 | 154 |
| 1920s | 10 | 21 | 273 | 129 | 18 |
| 1930s | 10 | 23 | 276 | 109 | 8 |
| 1940s | 10 | 21 | 336 | 174 | 92 |
| 1950s | 10 | 21 | 341 | 250 | 3 |
| 1960s | 10 | 20 | 333 | 227 | 4 |
| 1970s | 8 | 17 | 180 | 115 | 8 |
| 1980s | 8 | 20 | 233 | 188 | 3 |
| 1990s | 4 | 10 | 40 | 27 | 9 |
| **Total** | **100** | **220** | **3,496** | **2,274** | **339** |

A cell is a name, unit and whole number on a particular page. Net and gross entries count separately. The release contains 2,016 distinct page/name combinations on 91 pages, including 754 net and 1,520 gross readings. Nine pages yielded no releasable measurements. Fifteen pages retain open questions. Good cells can be shown while other entries on the same page stay withheld.

### What happened on the first pass

Each CLI process got one rendered image, the edition and page number, and no catalog, OCR, search results or previous answers. Two processes independently read the image in opposite directions. A third read the whole scan blind when evidence was missing, disputed or unusable. All runs used the same model family, so transcription errors can be correlated. No production volunteers are attributed to these runs.

- After the reruns, pairs agreed on 3,470 cells. The union also contained 18 incompatible readings and 28 single votes. Three pairs returned nothing. Ten malformed or non-unique input triples were discarded. A third reading on 20 pages recovered 26 agreements. Six conflicts and 22 single votes remained, including newly spotted entries. Agreement measures observed overlap only. Two readers can both miss the same row.
- The first 100-triple limit hid half of two double-panel wartime lists. Rereading the pages with a 240-triple limit took them from 200 to 373 agreed cells combined. The original six readings are counted in cost and excluded from the vote. New pages use the larger limit.
- OCR alignment requires a locally labeled unit, the full name and an exact amount on the same baseline in one table. The PDF text layer found 824 matches, Vision 1,929 and Tesseract 121, with overlap. Handling spaced thousands under a single gross heading and stray words in the remarks column added 154 candidates. The release uses the first supporting layer in that order. Just 11 released cells needed Tesseract after the others.
- Readers sometimes kept opposite occurrences of the same name. Monarch appears at 268 and 639 net tons on [1904 page 21](https://archive.org/download/HECCR1890/1904.pdf#page=21). A third vote cannot resolve this ambiguity. The explicit exclusions in build.mjs record the post-run audit. Five otherwise located cells were withheld. New volunteers are asked to omit all repeated names and flag incomplete work.
- A separate visual check examined the heading, name and number on 79 candidate crops from 49 pages. We saw no clear mismatch with the printed triples. Two checked namesakes were subsequently withheld. [Audit IDs](audit.json) identify the 77 retained checks. The first 42 used up to four distinct pages per decade in reading ID order. The remainder targeted conflicts, third readings, different OCR engines, dense pages and later layouts. This was an unblinded inspection by the implementing agent. It provides neither a population accuracy estimate nor independent historical corroboration.
- 339 released cells link to 265 distinct catalog pages. We require a unique normalized name within the edition year and a matching physical PDF citation. Without a page lead, an exact name, same unit and tonnage and pinned UKHO citation are required. Namesakes, inconsistent identifiers or measurements, and other ambiguous evidence prevent linking. The 141 ambiguous, 6 conflict and 1,788 unlinked cells are leads. The six conflict flags cover Shamrock, Elemore, War Puffin and Aegeo Star. One conflicting measurement holds both fields for that name. No new ships, historical corrections or loss events were asserted.

The campaign used 226 CLI readings including the six superseded ones. The CLI reported 3,609,047 tokens across those runs. Summed process time was 109.55 agent-minutes, about 20.76 released measurements per agent-minute. First launch to last answer took 15.53 minutes including pauses, with overlapping processes. These figures exclude engineering, local OCR, visual review and separate smoke tests. No per-call billing amounts were available. A token count cannot establish a dollar cost.

### What to do next

Treat repeated names as separate physical rows before attempting to establish an identity. Compare the build year, flag, official number and event against a separately published register or inquiry. Prioritize the four catalog conflicts and the 1930s alignment gap. Preserve a human-audited, held-out set including empty pages before widening automatic acceptance. Only four published cells required the final third vote. Keep third readings targeted and invest in layout checks first.

## Live queue

The new [deck](../../worker/transcription-deck.json) has 200 disjoint pages. Two fresh agent pairs exercised 1902 page 33 and 1906 page 58 against disposable local accounts, including retries and withdrawal. These tests produced 21 and 31 matching cells respectively. Both were erased and neither page was marked complete in production. Replaying 220 final readings through a disposable Worker with invalid input marked incomplete gave 87 complete pages and 13 held. The separate editorial process also examines gap notes for namesakes.

The live desk distributes the work to contributors’ own agents. A signed-in start opts in to private comparison. One account gets one 20-minute reservation and at most one retained vote per scan. This reduces accidental duplicate votes. It does not guarantee independent people or models. Start, mine and withdraw require same-origin browser requests. A single-purpose bearer works only for filing one immutable reading with an identical retry allowed until expiry. Only its digest is stored. Withdrawals erase that digest, reading and summary and recompute all remaining comparisons. An owner-linked receipt prevents voting again. Aggregate page counts are public. Only the owner can see their receipts and comparison counts. Open and reading counts reflect filings, so a reserved page without a filing still counts as open.

The Worker compares cells privately. A complete page means the submitted lists reconciled. Source integrity, OCR alignment and catalog linking are separate editorial checks. The server checks the edition digest supplied by the sender but cannot tell if the sender actually read a page. There is no automated promotion, publication consent, reputation, modification of the shared archive or production import of pilot votes. Live readings must remain private under the current consent.

## Reproduce or extend

Use Node 24, npm ci --ignore-scripts, Python 3.10+, Poppler, the [folio capture dependencies](../folio/capture.md), an authorized CLI and a private work directory outside Git. Use the [original returns](https://archive.org/details/HECCR1890) and their hOCR search text and page index gzip files, as in the [archive guide](../archive/README.md). Use the read-only [document index](../documents/README.md) for sampling and catalog lookup. File hashes are pinned in [volumes.json](../archive/volumes.json). The released audit and tests run without downloading these files.

Run from the repository root in Bash. Set SOURCES, WORK and READER_MODEL locally. Use a new directory for a different model or protocol. The historical reproduction uses the legacy cap first and then replaces only capped pages. Do not send restricted scans to external services without permission.

```bash
set -eu
umask 077
t=research/transcription
python3 "$t/sample.py" "$SOURCES" index.sqlite "$WORK"
cmp "$WORK/sample.json" "$t/sample.json"
cmp "$WORK/reserve.json" worker/transcription-deck.json
pages=$(node -p 'require("./research/transcription/sample.json").join(" ")')
python3 "$t/prepare.py" "$SOURCES" "$WORK" $pages
python3 "$t/prepare.py" "$SOURCES" "$WORK/embed" $pages --ocr embedded
swiftc -swift-version 6 -O research/folio/vision.swift -o research/folio/vision
python3 "$t/prepare.py" "$SOURCES" "$WORK" 1893-43 1979-37 1995-31 --ocr vision
ELS_OCR_REVISION=2 python3 "$t/prepare.py" "$SOURCES" "$WORK" $pages --ocr vision
node "$t/ocr.mjs" "$WORK"
```

The full release uses macOS Vision. The pilot used the default Vision detector on the first three pages and revision 2 on the rest after timeouts. Use preview for partial local coverage on other systems. For exact reproduction retain the private packets and reading files. Engines, library snapshots and agent responses vary across runs.

The following commands consume agent time. The runner uses temporary read-only sessions with high reasoning and priority service. It stops on a service limit or three failures. Inspect the first pair before scaling. Each invocation skips prior readings and limits new calls.

```bash
run_readers() {
  node "$t/run.mjs" --work "$WORK" --model "$READER_MODEL" --jobs 2 --confirm "$@"
}
run_readers --limit 2 1893-43
run_readers --limit 198
run_readers --third --limit 100
dense=$(node "$t/review.mjs" "$WORK" capped)
if [ -n "$dense" ]; then
  run_readers --dense --limit 200 $dense
  run_readers --dense --third --limit 100 $dense
fi
node "$t/build.mjs" "$WORK" preview
node "$t/replay.mjs" "$WORK"
```

Preview writes only to WORK. Review gap notes and compare the printed headers and rows against the results. With editorial review, build.mjs WORK release replaces the public JSON and report locally. Keep versioned copies in Git. The pilot audit IDs and known namesake exclusions apply to this draw only. The replay is offline and swaps the deck only inside its own process.

The export uses edition returns-1 and schema 1. IDs hash the ordered JSON array of original PDF digest, physical page, vessel, unit and value. The scan digest identifies the rendered CLI input. Each measurement contains a separate heading box, name and number boxes and a half-open word range in its named packet. Coordinates run from 0 to 10,000 from the top left. Text-layer control characters are masked in place. No source images, full OCR, agent notes or account data are distributed.

Source credit goes to Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive. The source metadata provides no explicit redistribution license for this collection. This release contains factual references only. It grants no rights to the scans or OCR. Consult the [individual catalog terms](../../public/data/library.json) for associated records. UKHO material contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). UKHO does not endorse this project. Never use these records for navigation.

For tests run npm test, then node tests/transcription-d1.mjs with ELS_RUNTIME_MODULES pointing at Wrangler’s node_modules. Run node tests/transcription-ui.cjs with playwright-core available and TEST_BROWSER pointing at Chromium. TRANSCRIPTION_PDF can point to the pinned 1893 PDF for the real highlight test. The additive transcription migration precedes deployment. Roll back the Worker first if needed, retaining the table to protect withdrawals.
