// The catalogue supplies the escaping function and the full source credit below.
export function renderHistory(history, esc, intro) {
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
    ${lead && /^https?:\/\//.test(lead.url) ? '<p class="history-lead">' + (lead.text === intro ? 'Source for the opening account · ' : esc(lead.text) + ' ') + link(lead.url, lead.label) + '</p>' : ''}
    ${scan && scanUrl !== lead?.url ? '<p>Possible match in ' + link(scanUrl, 'Lloyd’s casualty returns, ' + scan.year + ' (PDF p. ' + scan.page + ')') + (scan.checkDate ? '. The dates may differ. Check both records against the scan.' : '. Check the scan before citing it.') + '</p>' : ''}
  </section>`
}

const topics = { lead: 'Archive clue', incident: 'Incident', identity: 'Identity', voyage: 'Voyage' }

export function missionForm(slug, tasks, selected, esc) {
  const choice = tasks.find((t) => t.id === selected) || tasks[0]
  return `<form action="/donate" class="ship-missions">
    <input type="hidden" name="target" value="ship/${esc(slug)}">
    <fieldset><legend class="eyebrow">${tasks.length > 1 ? 'Choose a question' : 'Open question'}</legend>
      <div class="ship-topics">
        ${tasks.map((task) => `<label>
          <input type="radio" name="mission" value="${esc(task.id)}"${task === choice ? ' checked' : ''} aria-describedby="ask-${esc(task.id)}">
          ${esc(topics[task.id])}
        </label>
        <p id="ask-${esc(task.id)}">${esc(task.question)}</p>`).join('')}
      </div>
    </fieldset>
    <button class="cta">Help check this with AI →</button>
  </form>`
}
