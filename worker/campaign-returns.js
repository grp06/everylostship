import rows from './campaign-returns.json' with { type: 'json' }

// One historical volume read twice. These are navigation aids. A page
// number is the physical PDF page. A row fraction points down the paper,
// never to a site. Do not give these to an independent reader, the passage
// checker, the support relation, credit, a research event or the atlas.
export function pageHint(brief) {
  if (brief.ambiguous || brief.uncertain || !Object.hasOwn(rows, brief.key)) return
  const [edition, year, number, name, permille, heading, printed, gross, wording] = rows[brief.key]
  if (brief.vessel !== name || brief.year !== year || brief.slug !== brief.key.slice(4)) return
  const pdf = 'https://archive.org/download/HECCR1890/' + year + '.pdf#page=' + number
  const citation = brief.existing.find(
    (x) =>
      x.collection === 'returns' &&
      x.basis === 'ocr_candidate' &&
      x.edition === edition &&
      x.number === number &&
      x.page === pdf,
  )
  if (!citation) return
  const comparison = brief.catalogDate?.match(/^\d{4}-(\d{2}-\d{2})$/)?.[1]
  const dayCheck =
    printed && comparison ? (printed === comparison ? 'same month and day' : 'different month or day') : null
  const inspect =
    'Open PDF page ' +
    number +
    ', about ' +
    Math.round(permille / 10) +
    '% down. Verify the ship, table heading, entire row and notes before using any cell.'
  const next =
    dayCheck === 'different month or day'
      ? 'Try both dates in shipping news. Check what each one refers to, including any later rescue, report or declaration of loss.'
      : printed
        ? 'Search newspapers in the days following the printed day. Check the volume year, stage and ship independently.'
        : 'Compare the identity details with contemporary shipping reports. A table heading alone cannot date an event.'
  return {
    kind: 'scan lookup',
    method: 'returns-1',
    source: citation.title,
    document: citation.id,
    edition,
    pdf,
    attribution: 'Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive',
    collection: 'https://archive.org/details/HECCR1890',
    rights: 'Reference to the original scan. Check the terms at the source before reuse.',
    physicalPage: number,
    fromTopPercent: Math.round(permille / 10),
    vessel: name,
    ...(heading ? { tableHeading: heading } : {}),
    ...(printed ? { printedMonthDay: printed } : {}),
    ...(gross ? { grossTons: gross } : {}),
    ...(wording ? { broadWording: wording[1] } : {}),
    ...(dayCheck ? { dayCheck } : {}),
    status: 'search hint',
    support: 0,
    verification:
      'Two machine readings of the same scan. Identity, stage, year and place need independent evidence.',
    inspect,
    next,
  }
}

export function lookupInstructions(hint) {
  const terms = [
    hint.printedMonthDay && 'month and day ' + hint.printedMonthDay + ' (MM-DD)',
    hint.tableHeading && 'section “' + hint.tableHeading + '”',
    hint.grossTons && 'gross tons ' + hint.grossTons,
    hint.broadWording && 'broad wording “' + hint.broadWording + '”',
  ].filter(Boolean)
  return [
    hint.inspect,
    ...(terms.length ? ['Possible search terms from this page include ' + terms.join(', ') + '.'] : []),
    hint.next,
    'Never cite a machine reading or use it as the second account. A printed day may belong to a separate stage.',
  ].join(' ')
}
