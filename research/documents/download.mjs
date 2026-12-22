// Build small offline downloads through the public contract. Never read source bundles.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openIndex } from './local.js'
const [path, folder] = process.argv.slice(2)
const { db, fetch } = openIndex(path)
async function get(url) {
  const response = await fetch(new Request('http://localhost' + url))
  if (!response.ok) throw new Error(url + ' returned ' + response.status)
  return response.json()
}
const manifest = await get('/api/documents/manifest')
mkdirSync(folder)
function save(name, data) {
  writeFileSync(join(folder, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
}
save('manifest', manifest)
const groups = new Map(),
  pages = new Map()
let next = '/api/opportunities?priority=A&limit=24'
while (next) {
  const res = await get(next)
  for (const o of res.opportunities) {
    if (!groups.has(o.collection)) groups.set(o.collection, [])
    groups.get(o.collection).push(o)
    const { page, edition, document } = o.known.citations.find((c) => c.basis === 'ocr_candidate')
    if (!pages.has(page.id)) pages.set(page.id, { document, edition, ...page, priority: [] })
    pages.get(page.id).priority.push({ collection: o.collection, id: o.id })
  }
  next = res.next
}
for (const [code, opportunities] of groups) {
  const codes = new Set(opportunities.flatMap((o) => o.known.citations.map((c) => c.collection)))
  const credits = Object.fromEntries([...codes].map((c) => [c, manifest.collections[c]]))
  save('priority-' + code, { notice: manifest.notice, credits, opportunities })
}
save('pages', {
  notice: manifest.notice,
  credits: { returns: manifest.collections.returns },
  pages: [...pages.values()].sort((a, b) => b.priority.length - a.priority.length),
})
const documents = []
next = '/api/documents?limit=50'
while (next) {
  const res = await get(next)
  for (const item of res.documents) {
    const { document, editions, representations, ships, citations, shipsUrl } = await get(item.metadata)
    documents.push({ ...document, editions, representations, ships, citations, shipsUrl })
  }
  next = res.next
}
save('documents', { notice: manifest.notice, credits: manifest.collections, documents })
console.log({
  pages: pages.size,
  documents: documents.length,
  leads: Object.fromEntries([...groups].map(([k, v]) => [k, v.length])),
})
db.close()
