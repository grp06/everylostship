// Old links can carry a case assignment or a private log destination in the
// fragment. Resolve it here before redirecting the retired archive homepage.
function archiveLink() {
  const archive = location.pathname === '/archive.html' || location.pathname === '/archive'
  const query = new URLSearchParams(location.search)
  const params = new URLSearchParams()
  for (const name of ['ship', 'area', 'mode', 'target']) {
    if (query.has(name)) params.set(name, query.get(name))
  }
  const { hash } = location
  const assigned = params.has('ship') || params.has('area')
  if (['#leaderboard', '#credit', '#activity'].includes(hash)) return location.replace('/community.html')
  if (hash === '#investigations') return location.replace('/investigations/')
  if (hash === '#about') return location.replace('/#how')
  if (archive) {
    if (!assigned && !/^#(skill|search|case|researcher|log|privacy)(\/|$)/.test(hash))
      location.replace('/')
    return
  }
  if (hash === '#log') return location.replace('/atlas.html#logbook')
  if (hash === '#privacy') return
  const legacy = /^#(skill|case|researcher|search)(\/|$)/.test(hash)
  if (assigned || legacy)
    location.replace('/archive.html' + (params.size ? '?' + params : '') + (legacy ? hash : ''))
}
archiveLink()
window.addEventListener('hashchange', archiveLink)
