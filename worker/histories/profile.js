// The catalogue supplies the escaping function and the full source credit below.
export function renderHistory(slug, history, esc) {
  const { facts, date, lead, scan, tasks } = history
  const clues = [
    ['Record date', date],
    ['Built', facts.built],
    ['Builder’s town', facts.yard],
    ['Tonnage', facts.tonnage?.replace(/^\d+/, n => Number(n).toLocaleString('en-GB'))],
    ['Voyage', facts.route?.join(' to ')],
    [facts.cargo === 'ballast' ? 'Sailing in' : 'Cargo', facts.cargo],
    ['Events mentioned', facts.events?.join(' · ')],
    ['Weather', facts.weather],
  ].filter(([, value]) => value)
  const link = (url, title) => '<a href="' + esc(url) + '" rel="noreferrer">' + esc(title) + ' ↗</a>'
  const scanUrl = scan && 'https://archive.org/download/HECCR1890/' + scan.year + '.pdf#page=' + scan.page
  const questions = tasks.map(({ id, question }) =>
    '<li><a href="/campaign/ship/' + esc(slug) + '?mission=' + esc(id) + '">' +
      esc(id === 'lead' && lead?.question ? lead.question : question) + '<span aria-hidden="true">→</span></a></li>'
  ).join('')

  return `<section class="ship-history" id="history" aria-labelledby="history-title">
    <h2 id="history-title">Clues from the record</h2>
    <p>These details come from the <a href="#records">UK Hydrographic Office record</a>. They still need checking.${facts.events?.length > 1 ? ' The order of events is uncertain.' : ''}</p>
    <dl>${clues.map(([key, value]) => '<div><dt class="small">' + key + '</dt><dd>' + esc(value) + '</dd></div>').join('')}</dl>
    ${lead && /^https?:\/\//.test(lead.url) ? '<p class="history-lead">' + esc(lead.text) + ' ' + link(lead.url, lead.label) + '</p>' : ''}
    ${scan && scanUrl !== lead?.url ? '<p>Possible match in ' + link(scanUrl, 'Lloyd’s casualty returns, ' + scan.year + ' (PDF p. ' + scan.page + ')') + (scan.checkDate ? '. The dates may differ. Check both records against the scan.' : '. Check the scan before citing it.') + '</p>' : ''}
    ${questions ? `<h3>Send your agent to the archives</h3>
      <p>Choose a question to preview the research plan. To donate tokens, run the prompt in your own agent.</p>
      <ol>${questions}</ol>` : ''}
    <a class="cat-link" href="/histories/">Explore more ship histories →</a>
  </section>`
}
