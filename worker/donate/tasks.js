import scans from './scans.json' with { type: 'json' }
import leads from '../../research/histories/leads.json' with { type: 'json' }

// Each first search asks for one citable observation. Keep the ID and question
// stable for receipts. Give a new question a new ID even on the same ship.
function check(slug, name, question, method) {
  const lead = leads[slug]
  return {
    id: slug,
    slug,
    name,
    year: Number(slug.split('-').at(-2)),
    question,
    method,
    context: lead.text + ' Starting point: ' + lead.label + '.',
    source: lead.url,
    profile: '/wrecks/' + slug + '#history',
  }
}

export const featured = [
  check(
    'thistlemor-1909-9d812442a747',
    'Thistlemor',
    'How many people did Arndale take aboard alive from Thistlemor?',
    'Look for Arndale in the rescue account in inquiry 7357. Separate survivors from bodies recovered. Cite the passage or page that gives the count.',
  ),
  check(
    'heathfield-1910-e840d1e83880',
    'Heathfield',
    'Which shipyard launched the Heathfield that sank in 1910?',
    'Check the construction history on page 4 or a West Hartlepool shipbuilding register. Match the steamer by its 2,140 gross tons. Record the builder’s name as printed and any yard number.',
  ),
  check(
    'slieve-bloom-1918-824428387512',
    'Slieve Bloom',
    'What date did Lloyd’s record for the loss of Slieve Bloom?',
    'Check the Slieve Bloom row on PDF page 7 of https://archive.org/download/HECCR1890/1918.pdf against the vessel’s 1,071 gross tons. Record the printed date and column heading. The collision and sinking may have happened on different days.',
  ),
  check(
    'zetland-1898-2e12a0fcd74d',
    'Zetland',
    'What gross tonnage does Lloyd’s give for the Norwegian Zetland lost in April 1898?',
    'Read the row for 20 April on PDF page 21. Check the column headings for gross and net tonnage. The UK Hydrographic Office gives 751 gross tons. Report the printed figure even if it differs.',
  ),
  check(
    'mohegan-1898-fc4d8e33fdd6',
    'Mohegan',
    'Where was Mohegan bound when she left London in October 1898?',
    'Check the museum’s object description or a contemporary shipping notice. Cite the destination and the date or port of departure to distinguish this crossing.',
  ),
  check(
    'royal-adelaide-1872-43e49cb76ddb',
    'Royal Adelaide',
    'Which spirits were reported among Royal Adelaide’s cargo in 1872?',
    'Look for a named drink in the Maritime Archaeology Trust account or a contemporary report. Say whether the account describes the original cargo or goods recovered after the wreck. Avoid inferring quantities.',
  ),
  check(
    'empress-of-ireland-1914-a177899215a6',
    'Empress of Ireland',
    'Which vessel answered the distress call from Empress of Ireland?',
    'Search the Québec entry for “secours” or “sauvetage”, or check a Canadian museum account. Identify one responding vessel and what it did. Distinguish the rescue from the collision.',
  ),
  check(
    'birkenhead-1852-689cd41f0b38',
    'HMS Birkenhead',
    'Who was given priority in Birkenhead’s lifeboats in 1852?',
    'Read the museum’s account of the evacuation. Identify the groups it names and cite the paragraph describing who actually boarded. Leave out personal names.',
  ),
  check(
    'empress-queen-1916-a45afc398166',
    'Empress Queen',
    'Which lifeboat station helped rescue the crew of Empress Queen?',
    'Look near page 9 of the report or check a lifeboat service history for 2 February 1916. Distinguish the remaining crew from troops evacuated earlier. Give the station name only, without coordinates.',
  ),
  check(
    'medina-1917-7899b85ca72c',
    'Medina',
    'How was Medina fitted out for the royal voyage to India?',
    'Check the section on the 1911 voyage in the Maritime Archaeology Trust account. Cite one specific alteration made for the visit. Distinguish it from ordinary passenger fittings.',
  ),
  check(
    'afric-1917-61e039cedced',
    'Afric',
    'Which company owned Afric when she served as transport A19?',
    'Find the A19 entry in the Australian Imperial Force list or an Australian War Memorial catalogue record. Match the ship by tonnage and distinguish the owner from the chartering government.',
  ),
  check(
    'britannic-1916-6f89bf4e8ce9',
    'HMHS Britannic',
    'How long did Britannic stop in Naples on her final voyage?',
    'Read the sixth voyage in the hospital ship chronology. Cite the arrival and departure dates in November 1916. If times are missing, report calendar dates only.',
  ),
  check(
    'pomeranian-1918-741040e48687',
    'Pomeranian',
    'Which company acquired Grecian Monarch before she became Pomeranian?',
    'Find the Pomeranian section on the Dorset panel or a fleet register. Check for the 1882 launch and a transfer around 1887. Cite the purchaser and distinguish it from the shipbuilder.',
  ),
]

export const tasks = [
  ...featured,
  ...scans.map(([slug, name, date, gross, page, conflict]) => {
    const year = Number(date.slice(0, 4))
    return {
      id: slug,
      slug,
      name,
      year,
      question:
        'What date does Lloyd’s casualty return give for ' +
        name +
        ' (' +
        year +
        ', ' +
        gross +
        ' gross tons)?',
      method:
        'Open PDF page ' +
        page +
        ' of the ' +
        year +
        ' volume. Read the printed column heading, vessel row and date. Check the gross tonnage and quarter. Cite both the page and the row. If the row is missing or ambiguous, explain the mismatch instead of guessing.',
      context:
        'UK Hydrographic Office catalog date: ' +
        date +
        '. ' +
        (conflict ? 'The records may disagree. ' : '') +
        'The page is a candidate match. Check which event the date describes.',
      source: 'https://archive.org/download/HECCR1890/' + year + '.pdf#page=' + page,
      profile: '/wrecks/' + slug + '#history',
    }
  }),
]
