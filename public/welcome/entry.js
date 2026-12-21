// Preserve existing catalog, contribution and profile deep links.
function archiveLink() {
  const query = new URLSearchParams(location.search)
  const params = new URLSearchParams()
  for (const name of ['ship', 'area', 'mode', 'target']) {
    if (query.has(name)) params.set(name, query.get(name))
  }
  const archive =
    /^#(skill|log|about|credit|privacy|case|researcher|search|investigations|leaderboard|activity)(\/|$)/.test(
      location.hash,
    )
  if (archive || params.has('ship') || params.has('area'))
    location.replace('/archive.html' + (params.size ? '?' + params : '') + (archive ? location.hash : ''))
}
archiveLink()
window.addEventListener('hashchange', archiveLink)
