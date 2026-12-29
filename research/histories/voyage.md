# Reading a reported passage and builder's town

`voyage.extract(note)` reads the pinned UKHO circumstances of loss after the
private adapter has matched the observation. All returned labels come from
a fixed list of port and town names. Only case and spacing are normalized.
The spelling in the report remains significant. A name such as Sydney does
not imply a country or a map location.

* `route` gives the two named endpoints of a reported passage, in order.
  The destination records intent. It cannot establish arrival or the path
  taken. A single explicit passage clause must name two distinct places.
  The extractor drops ambiguous wording and common military service terms.
  The caller must still check vessel type, era and publication eligibility
  against structured fields, since a note alone cannot establish them.
* `yard` gives the town reported in a dated construction statement. It
  can be the builder's address. Use “Builder's town” and avoid inferring
  the actual launch site. Owner, registration and loss statements alone
  cannot qualify. A second build reference suppresses this field.

## Checks

Run `python3 -B -m doctest research/histories/voyage.md` from the repository
root. These synthetic examples cover direction, spelling, precision and
abstentions.

```pycon
>>> from research.histories.voyage import extract
>>> extract("Built in 1904 by Example & Co., Ltd., Greenock. Passage Bombay for London.")
{'route': ['Bombay', 'London'], 'yard': 'Greenock'}
>>> extract("Vessel was built 1904 at West Hartlepool. On passage from Cardiff to Cape Town.")
{'route': ['Cardiff', 'Cape Town'], 'yard': 'West Hartlepool'}
>>> extract("Whilst on passage New York for Belfast in ballast.")
{'route': ['New York', 'Belfast']}
>>> extract("Built in 1904 by Example & Co, was bombed and sunk at St Nazaire.")
{}
>>> extract("Built in 1904 by Example & Co. Owned by Example Line, Liverpool.")
{}
>>> extract("Built in 1904 at Hull. Rebuilt in 1916 at London.")
{}
>>> extract("Passage Liverpool for Dublin. Passage Dublin for Cardiff.")
{}
>>> extract("Possibly on passage Cardiff for London.")
{}
>>> extract("Passage Cardiff for London. On patrol.")
{}
>>> extract("Passage Cardiff for Cardiff.")
{}
>>> extract("Passage Liverpool for London Bridge.")
{}
>>> extract("Passage Liverpool for 51N 01E.")
{}
>>> extract("Foundered off Dover. Crew landed at Calais.")
{}
>>> extract(None)
{}

```

In a local check on 21,996 matched observations, the extractor returned
2,038 passages and 1,967 builder towns on 3,396 distinct rows before
publication filters. All output values belonged to the list. To sample
the matches, sort each field's hits by the SHA-256 digest of the UTF-8
string `field|slug` and inspect the first 25 matches per field. All 50
matched clauses supported the extracted labels and order in that check.
This tests transcription only. It cannot resolve errors in the source or
verify which particular voyage a report describes.
