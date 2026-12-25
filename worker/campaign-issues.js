import slips from './campaign-issues.json' with { type: 'json' }
import tables from './campaign-tables.json' with { type: 'json' }

// Only a literal reference in the one inventory entry that supplied this
// subject. The column cites a publication. It does not contain a second vote,
// a checked page, a report about the ship, or a date for the incident.
function issue(value, loss) {
  if (!Array.isArray(value) || value.length !== 2) return
  const [number, published] = value
  if (
    !Number.isSafeInteger(number) ||
    number < 5000 ||
    number >= 20000 ||
    typeof published !== 'string' ||
    !/^18(?:2[7-9]|[3-6]\d)-\d\d-\d\d$/.test(published)
  )
    return
  const paper = new Date(published + 'T00:00:00Z')
  const delay = (paper.getTime() - Date.parse(loss)) / 86400000
  if (
    !Number.isInteger(delay) ||
    delay < 0 ||
    delay > 62 ||
    paper.toISOString().slice(0, 10) !== published ||
    !paper.getUTCDay()
  )
    return
  return {
    title: 'Lloyd’s List',
    issue: number,
    published,
    // This is the society's month selector. Never synthesize a scan URL,
    // assume the day exists there, or send a user-contributed query string.
    browse:
      'https://www.uspcs.org/resource-center/research-projects/lloyds-list-newspapers-2/?uspcs-year-month=' +
      published.slice(0, 7),
  }
}

export function issuePointer(brief) {
  const pub = tables.publications.ie
  if (
    brief.ambiguous ||
    brief.uncertain ||
    (brief.key !== 'gap-' + brief.slug && brief.key !== 'record-' + brief.slug) ||
    !Object.hasOwn(slips.subjects, brief.key) ||
    pub.edition !== slips.edition ||
    pub.rawSha256 !== slips.raw ||
    pub.sha256 !== slips.digest
  )
    return
  const [line, name, loss, entries] = slips.subjects[brief.key]
  if (
    brief.vessel !== name ||
    brief.catalogDate !== loss ||
    String(brief.year) !== loss.slice(0, 4) ||
    !Number.isSafeInteger(line) ||
    line < 1 ||
    !Array.isArray(entries) ||
    !entries.length ||
    entries.length > 3
  )
    return
  const doc = brief.existing.find(
    (c) =>
      c.basis === 'catalog' &&
      c.collection === 'ie' &&
      c.edition === pub.edition &&
      c.url === pub.url &&
      c.id === brief.slug + ':' + pub.edition + ':work:catalog:row-' + line,
  )
  if (!doc) return
  const papers = entries.map((x) => issue(x, loss))
  if (papers.some((x) => !x)) return
  return {
    method: 'issue-index-1',
    status: 'register citation',
    support: 0,
    document: doc.id,
    url: pub.url,
    edition: pub.edition,
    credit: pub.credit + ' Publication dates and issue numbers extracted from Record Source.',
    licence: pub.licence,
    version: pub.version,
    publicFile: '/data/ie.csv.gz',
    publicRow: line,
    digest: pub.sha256,
    originalDigest: pub.rawSha256,
    newspapers: papers,
    inspect:
      'The Irish register cites Lloyd’s List. Open the month and choose the printed day. Look for ' +
      name +
      ' in the casualty reports. Check the issue number, vessel and incident on the scan.',
    warning:
      'A newspaper citation is a lead. The scans may be incomplete. A publication day cannot establish a wreck day. The inventory and its reference supply no independent support.',
    next: 'If you find the report, check for a different ship, a port call or a later update. Trace any reprint back to this issue.',
  }
}

export function issueInstructions(hint) {
  const lookup = hint.newspapers.map(
    (p) => p.title + ' no. ' + p.issue + ', published ' + p.published + ' (' + p.browse + ')',
  )
  return [hint.inspect, lookup.join(' and ') + '.', hint.warning, hint.next].join(' ')
}
