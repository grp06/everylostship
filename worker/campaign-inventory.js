import index from './campaign-inventory.json' with { type: 'json' }

// Same name and date are navigation keys only. No proposed stage, award,
// location, or new citation. A list and this compilation may be dependent.
const table =
  'https://www.boem.gov/sites/default/files/uploadedFiles/BOEM/About_BOEM/BOEM_Regions/Alaska_Region/Ships/2011_Shipwreck.pdf'
const catalog = 'd7b84362bd68aba2eb03d6fc54dc112b43039324baa24d2f673455b7a5bf9285'
const digest = '38e4df55e5fc31b940b53d84e918030048063326ce3d930241f492168257b157'

export function inventoryPointer(brief) {
  if (
    brief.ambiguous ||
    brief.uncertain ||
    brief.caution ||
    typeof brief.key !== 'string' ||
    index.catalog !== catalog ||
    index.pdf !== digest ||
    !Object.hasOwn(index.rows, brief.key)
  )
    return
  const row = index.rows[brief.key]
  if (!Array.isArray(row) || row.length !== 4) return
  const [name, day, edition, page] = row
  const prefix = /^(record|gap|review|compare)-/.exec(brief.key)?.[0]
  if (!prefix || brief.slug !== brief.key.slice(prefix.length)) return
  if (
    typeof day !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    typeof name !== 'string' ||
    !/^[A-Z][A-Za-z ]{4,35}$/.test(name) ||
    typeof edition !== 'string' ||
    !/^ed-[a-f0-9]{24}$/.test(edition) ||
    name !== brief.vessel ||
    day !== brief.catalogDate ||
    !Number.isInteger(brief.year) ||
    String(brief.year) !== day.slice(0, 4) ||
    brief.year < 1978 ||
    brief.year > 2000 ||
    !Number.isInteger(page) ||
    page < 412 ||
    page > 610 ||
    !brief.readings?.some((x) => x.area === 'North Pacific')
  )
    return
  const base = brief.existing?.find(
    (x) =>
      x.collection === 'wiki' &&
      x.basis === 'catalog' &&
      x.edition === edition &&
      typeof x.id === 'string' &&
      x.id.startsWith(brief.slug + ':' + edition + ':work:catalog:'),
  )
  if (!base) return
  return {
    method: 'alaska-page-1',
    kind: 'possible entry',
    support: 0,
    source: 'Bureau of Ocean Energy Management, Alaska Shipwreck Table (2011)',
    version: '2011',
    digest,
    physicalPage: page,
    url: 'https://www.boem.gov/regions/alaska-ocs-region/alaska-shipwrecks-1729-2000',
    pdf: table + '#page=' + page,
    basedOn: base.id,
    inspect:
      'Look for the exact vessel name on page ' +
      page +
      ' of the Alaska Shipwreck Table. Compare the printed date, vessel type and event with the original account cited in the row. A matching name and day can refer to a different incident.',
    warning:
      'Start here to find the original report. The list may draw on this table. Neither the page match nor the table’s date establishes when a particular event occurred. No evidence or points.',
    next: 'Trace the cited original account with a separate public search. Compare the ship, date and stage. Do not disclose personal details, exact positions or site identifiers.',
  }
}
export function inventoryInstructions(hint) {
  return [
    hint.inspect,
    hint.source + ' (PDF page ' + hint.physicalPage + ').',
    hint.warning,
    hint.next,
    'Keep the table as a research lead only. File an independent source.',
  ].join(' ')
}
