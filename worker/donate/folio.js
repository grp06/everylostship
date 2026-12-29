import collection from '../../public/folio/collection.json' with { type:'json' }
import library from '../../public/data/library.json' with { type: 'json' }

// Use the catalog's immutable editions. Never make a server-side request to
// a submitted URL. A target does not disclose names or existing readings.
export function folioTarget(year, number) {
  const volume = library.returns.find(v => String(v.year) === year)
  if (!volume || !/^[1-9]\d{0,3}$/.test(number) || Number(number) > volume.pages) return null
  return { task: {
    id: 'folio/' + year + '/' + number,
    name: 'Lloyd’s casualty returns · Page ' + number,
    year: volume.year,
    question: 'What can you read directly from the vessel rows on PDF page ' + number + '?',
    method: 'Check the scan, headings and neighboring rows. Separate net from gross tonnage. Skip uncertain readings. A second reading of this page checks transcription only.',
    source: volume.pdf + '#page=' + number,
    page: Number(number),
    sha256: volume.sha256,
    profile: '/folio',
  } }
}

// Store bounded structured readings with their existing private receipt, so
// claim, expiry, retry and retention apply atomically. No guest-supplied text
// can contain the separator (the plain report validator rejects newlines).
export function packFolio(task, b, summary, { check, clean }) {
  const { folio, url } = b
  check(task?.id?.startsWith('folio/') && url === task.source && folio?.sha256 === task.sha256,
    'Use the assigned page and exact edition digest.')
  check(Object.keys(folio).length === 2 && Array.isArray(folio.rows) && folio.rows.length > 0 &&
    folio.rows.length <= 60, 'Provide 1 to 60 readings.')
  const seen = new Set()
  for (const row of folio.rows) {
    check(Array.isArray(row) && row.length === 3 && row.every(v => typeof v === 'string'), 'Use vessel, field and value.')
    const [vessel, field, value] = row
    check(clean({ vessel }, 'vessel', 1, 70) === vessel &&
      /^[\p{L}\p{M}\d .’'&()\-]+$/u.test(vessel) && /\p{L}/u.test(vessel) &&
      !/[\da-f]{24}|\d{6}/i.test(vessel), 'Use a printed vessel name only.')
    const key = vessel.toLowerCase() + '/' + field
    check(!seen.has(key), 'Omit duplicate or ambiguous rows.')
    seen.add(key)
    if (['tonnage.net','tonnage.gross'].includes(field)) {
      check(/^[1-9]\d{0,6}$/.test(value), 'Use whole printed tons only.')
    } else {
      const time = Date.parse(value)
      check(field === 'loss.date' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value &&
        Number(value.slice(0,4)) === task.year, 'Use an explicit loss date in the assigned year.')
    }
  }
  return summary + '\n' + JSON.stringify(folio.rows)
}

export function unpackFolio(task, report) {
  if (!task?.id?.startsWith('folio/') || !report.summary?.includes('\n')) return report
  const [summary, body] = report.summary.split('\n')
  const rows = JSON.parse(body)
  return { ...report, summary, folio: { page: task.page, sha256: task.sha256, rows }, pageCheck: pageCheck(task, rows) }
}

// Feedback compares submitted cells to this edition's small reviewed sample.
// It never claims to authenticate the caller, the supplied bytes or the event.
export function pageCheck(task, rows) {
  const page = collection.documents.find(d=>d.sha256===task.sha256)?.pages.find(p=>p.number===task.page)
  const result = { matching:0, different:0, unchecked:0 }
  for (const [vessel,field,value] of rows) {
    const ref = page?.readings.find(r=>r.state==='agreement' && r.field===field &&
      r.vessel.toLowerCase()===vessel.toLowerCase())
    result[!ref ? 'unchecked' : value===ref.value ? 'matching' : 'different']++
  }
  return result
}
