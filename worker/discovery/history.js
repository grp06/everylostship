// Editorial citations and the public question are the only parts of a search
// shown here. A lead or a review decision alone never supplies an answer.
export function discoveryHistory(discovery, esc, ext, more) {
  if (!discovery) return ''
  const { state, question, slug } = discovery
  if (state !== 'resolved') {
    const labels = { open: 'Open question', evidence: 'Evidence found', review: 'Under review' }
    return `<aside class="discovery-status" id="discoveries">
      <strong>${labels[state]}</strong> ${esc(question)}
    </aside>`
  }

  const steps = discovery.evidence.map(({ title, text, url, locator }) =>
    `<li><h3>${esc(title)}</h3><p>${esc(text)}</p>${ext(url, locator)}</li>`,
  )
  const next = discovery.followups.map(({ id, question, state }) => {
    const status = state === 'review' ? 'Under review' : 'Awaiting review'
    const text = state ? question + ' · ' + status + '. Check independently' : question
    return more('/donate?target=ship/' + slug + '/' + id, text)
  })
  return `<section class="discovery" id="discoveries" aria-labelledby="discovery-title">
    <div class="eyebrow">Resolved · ${esc(question)}</div>
    <h2 id="discovery-title">${esc(discovery.answer)}</h2>
    ${discovery.credit ? `<p class="guest-credit">${esc(discovery.credit)}</p>` : ''}
    <ol aria-label="How the evidence fits together">${steps.join('')}</ol>
    ${next.length ? `<h3>What’s still open?</h3>
      <p>Choose a question to check with your AI agent in up to 15 minutes.</p>
      ${next.join('')}` : ''}
  </section>`
}
