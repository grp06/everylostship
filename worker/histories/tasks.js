import { featuredMission } from '../discovery/state.js'

const fullDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthYear = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function voyageDate(date) {
  if (date.length === 4) return 'in ' + date
  if (date.length === 7) return 'in ' + monthYear.format(new Date(date))
  return 'around ' + fullDate.format(new Date(date))
}

// One question per distinct line of evidence, only for campaign-eligible ships.
export function missions({ name, date, kind, region, facts: f, scan, lead }, slug) {
  if (!date) return []
  const tasks = []
  const ship = name + ' (' + [kind, date].filter(Boolean).join(', ') + ')'
  if (lead) {
    const featured = featuredMission(slug, 'lead')
    tasks.push({
      id: 'lead',
      question: featured?.question || lead.question,
      ...(featured && { context: featured.detail }),
      method: 'Start with ' + lead.label + '. ' + (featured ? lead.question : lead.text) +
        ' Trace the claim to an original document and compare it with an independently written casualty account.',
    })
  }
  const details = [...(f.events || []), f.weather].filter(Boolean).join(', ')
  tasks.push({
    id: 'incident',
    question: scan?.checkDate
      ? 'Why might the date for ' + ship + ' differ from the date in Lloyd’s casualty returns?'
      : date.length < 10
        ? 'What exact date can a contemporary report establish for the incident involving ' + ship + '?'
        : details
          ? 'Which details of the incident involving ' + ship + ' can a contemporary account confirm or correct? The record mentions “' + details + '”.'
          : 'What happened to ' + ship + (region ? ' in the ' + region : '') + ', according to the earliest casualty report?',
    method: (scan ? 'Check the printed row on page ' + scan.page + ' of the ' + scan.year + ' PDF against the vessel particulars. ' : '') +
      'Look for a dated inquiry, log or newspaper casualty column. Separate the first incident from any later loss, rescue and publication dates.',
  })
  if (f.built || f.tonnage || f.yard) {
    const clues = [f.built && 'a build year of ' + f.built, f.yard && 'a builder in ' + f.yard, f.tonnage && 'a tonnage of ' + f.tonnage].filter(Boolean)
    tasks.push({
      id: 'identity',
      question: 'Which register entry matches ' + ship + '? The record lists ' + clues.join(' and ') + '.',
      method: 'Look for the vessel in a fleet or shipping register from ' + date.slice(0,4) + ' or the preceding edition. Compare the builder, official number and former names with a casualty report.' +
        (f.tonnage ? ' Compare only tonnages measured on the same basis.' : ''),
    })
  }
  if (f.cargo || f.route) {
    const featured = featuredMission(slug, 'voyage')
    const clues = [f.route?.join(' to '), f.cargo].filter(Boolean).join(', ')
    tasks.push({
      id: 'voyage',
      question: featured?.question || 'Where was ' + name + ' bound ' + voyageDate(date) + '?',
      ...(featured && { context: featured.detail }),
      method: (featured ? 'Check both departure ports and cargo descriptions. ' : 'Treat the catalog entry (' + clues + ') as a clue to verify. ') +
        'Search outward clearances and shipping news around the incident. Match the departure to a dated casualty account. Distinguish the intended destination from the last port of call.',
    })
  }
  // A tailored archive question can subsume one or more standard checks.
  return tasks.filter(t => !lead?.replaces?.includes(t.id))
}
