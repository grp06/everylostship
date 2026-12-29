// The Worker also imports this vocabulary. Volunteers never submit raw archive text.
export const events = {
  stranding: 'Stranding or grounding',
  sinking: 'Sinking or foundering',
  collision: 'Collision with a vessel',
  leak: 'Leak or flooding',
  fire: 'Fire',
  abandonment: 'Abandonment',
  other: 'Another event',
}
export const kinds = {
  day: 'Printed date',
  year: 'Year built',
  number: 'Official number',
  tons: 'Gross tonnage',
  event: 'First event',
}
export const questionParts = {
  year: ['When was ', ' built?'],
  number: ['What was ', '’s official number?'],
  tons: ['What gross tonnage is listed for ', '?'],
  event: ['What happened to ', ' first?'],
  day: ['What date is printed for ', '?'],
}

export function readingSource(task) {
  if (task.source === 'ireland')
    return {
      source: 'Wreck Inventory of Ireland',
      url: 'https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland',
    }
  if (task.source === 'returns')
    return {
      source: 'Lloyd’s casualty returns',
      url: 'https://archive.org/download/HECCR1890/' + task.year + '.pdf#page=' + task.page,
    }
  return {
    source: 'Lloyd’s Register of Shipping',
    url: 'https://archive.org/details/' + task.volume + '/page/n' + task.page,
  }
}

export const months =
  'January February March April May June July August September October November December'.split(' ')

export function isAnswer(task, value) {
  if (typeof value !== 'string' || !Object.hasOwn(kinds, task.kind)) return false
  if (value === 'unclear') return true
  switch (task.kind) {
    case 'event':
      return Object.hasOwn(events, value)
    case 'year':
      return /^\d{4}$/.test(value) && +value >= 1600 && +value <= task.year
    case 'number':
      return /^[1-9]\d{2,6}$/.test(value)
    case 'tons':
      return /^[1-9]\d{0,5}$/.test(value)
    case 'day': {
      if (value === 'qualified' || value === 'blank') return true
      if (!/^(0[1-9]|1[012])-(0[1-9]|[12]\d|3[01])$/.test(value)) return false
      const [month, day] = value.split('-').map(Number)
      // The year of the volume need not be the year of the incident.
      return day <= [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month]
    }
  }
}

export function reading(kind, value) {
  if (value === 'unclear') return 'Couldn’t tell'
  if (value === 'qualified') return 'No single exact date'
  if (value === 'blank') return 'Blank date cell'
  if (kind === 'event') return events[value]
  if (kind === 'day') return +value.slice(3) + ' ' + months[+value.slice(0, 2) - 1]
  return value
}
