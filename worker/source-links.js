// Add ordinary publisher links to existing citations. Never fetch a contributed URL here.
// Internet Archive leaves start at zero. PDF page numbers count the cover as page one.
export function readingLinks(url) {
  const page = /^https:\/\/archive\.org\/download\/HECCR1890\/(\d{4})\.pdf#page=([1-9]\d{0,3})$/.exec(url)
  if (page) {
    const base = 'https://archive.org/download/HECCR1890/' + page[1]
    return { scan: base + '/page/n' + (Number(page[2]) - 1) + '.jpg', text: base + '_djvu.txt' }
  }
  const leaf = /^https:\/\/archive\.org\/details\/([\w-]+)\/page\/n(\d+)$/.exec(url)
  if (leaf) return { scan: 'https://archive.org/download/' + leaf[1] + '/page/n' + leaf[2] + '.jpg' }
  if (url === 'https://resources.huygens.knaw.nl/das/voyages')
    return { csv: 'https://resources.huygens.knaw.nl/das/voyages_with_details.csv' }
  return {}
}
