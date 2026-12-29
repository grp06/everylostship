// One question per distinct line of evidence, only for campaign-eligible ships.
export function missions({ name, date, kind, region, facts: f, scan, lead }) {
  if (!date) return []
  const tasks = []
  const ship = name + ' (' + [kind, date].filter(Boolean).join(', ') + ')'
  if (lead) tasks.push({
    id: 'lead',
    question: lead.question,
    method: 'Start with ' + lead.label + '. ' + lead.text + ' Trace the claim to an original document and compare it with an independently written casualty account.',
  })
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
    const passage = f.route ? ' from ' + f.route.join(' to ') : ''
    tasks.push({
      id: 'voyage',
      question: f.route
        ? 'Did ' + ship + ' sail' + passage + (f.cargo === 'ballast' ? ' in ballast' : f.cargo ? ' carrying ' + f.cargo : '') + '?'
        : 'Which ports did ' + ship + ' sail between' + (f.cargo === 'ballast' ? ' on the reported ballast voyage' : ' with the reported cargo of ' + f.cargo) + '?',
      method: 'Search ' + (f.route ? f.route[0] + ' outward clearances' : 'outward clearances') + ' and shipping news around the incident. Match the departure to a dated casualty account. Distinguish the intended destination from the last port of call.',
    })
  }
  // A tailored archive question can subsume one or more standard checks.
  return tasks.filter(t => !lead?.replaces?.includes(t.id))
}
