// The catalogue supplies the escaping function and the full source credit below.
export function renderHistory(history, esc) {
  const { facts, date, lead, scan } = history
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
  return `<section class="ship-history" id="history" aria-labelledby="history-title">
    <h2 id="history-title">Clues from the record</h2>
    <p>These details come from the <a href="#records">UK Hydrographic Office record</a>. They still need checking.${facts.events?.length > 1 ? ' The order of events is uncertain.' : ''}</p>
    <dl>${clues.map(([key, value]) => '<div><dt class="small">' + key + '</dt><dd>' + esc(value) + '</dd></div>').join('')}</dl>
    ${lead && /^https?:\/\//.test(lead.url) ? '<p class="history-lead">' + esc(lead.text) + ' ' + link(lead.url, lead.label) + '</p>' : ''}
    ${scan && scanUrl !== lead?.url ? '<p>Possible match in ' + link(scanUrl, 'Lloyd’s casualty returns, ' + scan.year + ' (PDF p. ' + scan.page + ')') + (scan.checkDate ? '. The dates may differ. Check both records against the scan.' : '. Check the scan before citing it.') + '</p>' : ''}
  </section>`
}

export function missionForm(slug, tasks, selected, esc) {
  const choice = tasks.find((t) => t.id === selected) || tasks[0]
  return `<form action="/campaign/ship/${esc(slug)}" class="ship-missions">
    <fieldset><legend>Choose what to check</legend>
      ${tasks.map((task) => `<label>
        <input type="radio" name="mission" value="${esc(task.id)}"${task === choice ? ' checked' : ''}>
        <span>${esc(task.question)}</span>
      </label>`).join('')}
    </fieldset>
    <div class="routes"><button class="cta">Send your agent →</button></div>
    <p class="quiet">Preview the assignment first. Research starts when you run the prompt with your own agent.</p>
  </form>`
}
