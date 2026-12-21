import trial from '../trial.json' with { type: 'json' }
import labels from '../prospective/labels.json' with { type: 'json' }
import questions from '../prospective/questions.json' with { type: 'json' }
import review from '../prospective/review.json' with { type: 'json' }
import { load, normalize } from './index.js'
import { search } from './search.js'

const data = load(process.argv[2])
const examples = []
for (const { name, links, year } of trial) {
  const pages = links.map(([, url]) => url).filter(url =>
    url.startsWith(`https://archive.org/download/HECCR1890/${year}.pdf#page=`))
  if (pages.length) examples.push({
    name: name.replace(/ \((PROBABLY|POSSIBLY|STERN SECTION)\)$/, ''),
    year: String(year), pages
  })
}
const reviewed = []
for (const { id, page } of review) {
  if (!page) continue
  const { date, gross } = questions.find(q => q.id === id)
  const year = date.slice(0, 4)
  reviewed.push({
    name: labels.find(l => l.id === id).name, year, number: String(gross),
    pages: [`https://archive.org/download/HECCR1890/${year}.pdf#page=${page}`]
  })
}

function measure(cases, mode) {
  let recovered = 0, returned = 0, first = 0, direct = 0
  const misses = []
  for (const { name, year, number, pages } of cases) {
    const variants = mode === 'variants' && normalize(name).replaceAll(' ', '').length >= 6
    const { hits } = search(data, {
      year, variants, name: mode === 'number' ? undefined : name,
      number: ['both', 'number'].includes(mode) ? number : undefined
    })
    returned += hits.length
    if (hits.some(hit => pages.includes(hit.url))) {
      recovered++
      if (pages.includes(hits[0].url)) first++
      if (hits.some(hit => !hit.via && !hit.directory && pages.includes(hit.url))) direct++
    } else misses.push(name)
  }
  return { mode, cases: cases.length, recovered, first, direct, returned, misses }
}

console.log(JSON.stringify({
  trial: ['name', 'variants'].map(mode => measure(examples, mode)),
  reviewed: ['name', 'variants', 'number', 'both'].map(mode => measure(reviewed, mode))
}, null, 2))
