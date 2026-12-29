// Shared by the originating tab and My receipts. Only the displayed research
// fields belong in an export. Never copy the page URL or the response object.
function renderPrivateReport(panel, result, { name, question, day }) {
  const { summary, outcome, update, locator, url } = result
  const report = document.createElement('div')
  report.className = 'research-report'
  function line(tag, value, parent = report) {
    const node = document.createElement(tag)
    node.textContent = value
    parent.append(node)
    return node
  }

  const label = 'Private · Unverified agent notes'
  line('small', [label, update].filter(Boolean).join(' · '))

  // Keep the original wording, including caveats. Older reports have no
  // labels. Give their opening sentence emphasis when it fits as a headline.
  const sections = summary.split(/\s+(Evidence|Uncertainty|Next question):\s+/i)
  const marked = /^Finding:\s+/i.test(summary)
  const finding = marked ? sections[0].replace(/^Finding:\s+/i, '') : summary
  const sentences = finding.split(/(?<=[.!?])\s+(?=[A-Z])/)
  if (marked && finding.length <= 160) {
    line('h2', finding)
  } else {
    const first = sentences[0]
    if (first.length >= 15 && first.length <= 160 && !/\b(?:Mr|Mrs|Dr|No|Capt|[A-Z])\.$/.test(first))
      line('h2', sentences.shift())
    let paragraph = ''
    for (const sentence of sentences) {
      if (paragraph.length > 150) {
        line('p', paragraph)
        paragraph = ''
      }
      paragraph += (paragraph ? ' ' : '') + sentence
    }
    if (paragraph) line('p', paragraph)
  }
  if (marked) {
    for (let i = 1; i < sections.length; i += 2) {
      line('strong', sections[i])
      line('p', sections[i + 1])
    }
  }

  if (result.folio) {
    line('strong', 'Page readings · Unverified')
    if (result.pageCheck) {
      const { matching, different, unchecked } = result.pageCheck
      line('p', 'Compared with the public page sample · ' + matching + ' match · ' + different + ' differ · ' + unchecked + ' unchecked')
    }
    const list = line('ul', '')
    for (const [vessel, field, value] of result.folio.rows)
      line('li', vessel + ' · ' + field.split('.').reverse().join(' ') + ' · ' + value, list)
    line('small', 'Two readings of one page can agree and still be wrong. Compare a different original source.')
  }
  if (locator) {
    line('strong', 'Where to look')
    line('p', locator)
  }
  if (url) {
    // Match the complete original URL, including the archive's document
    // path. Other citations stay selectable text, even on the same host.
    const documents = [
      /^https:\/\/www\.kirkoid\.com\/thistlemor\/Devon%20Newspapers%201909\.pdf(?:#page=\d{1,4})?$/,
      /^https:\/\/plimsoll\.southampton\.gov\.uk\/SOTON_Documents\/Plimsoll\/\d{1,7}\.pdf(?:#page=\d{1,4})?$/,
      /^https:\/\/www\.nb\.no\/items\/[a-f0-9]{32}(?:\?page=\d{1,6})?$/,
      /^https:\/\/archive\.org\/download\/HECCR1890\/\d{4}\.pdf(?:#page=\d{1,4})?$/,
      /^https:\/\/discovery\.nationalarchives\.gov\.uk\/details\/r\/C\d+$/,
    ]
    if (documents.some((pattern) => pattern.test(url))) {
      const link = line('a', 'Open source at ' + new URL(url).hostname + ' ↗')
      link.href = url
      link.target = '_blank'
      link.rel = 'noopener noreferrer nofollow'
      link.referrerPolicy = 'no-referrer'
    } else {
      line('code', url)
    }
  }

  const text = [
    ['Every Lost Ship', name, day].filter(Boolean).join(' · '),
    label,
    question,
    outcome === 'lead' ? 'Lead' : 'Unresolved',
    summary,
    ...(result.folio ? [result.folio.rows.map(row => row.join(' · ')).join('\n'), 'SHA-256 ' + result.folio.sha256] : []),
    [locator, url].filter(Boolean).join('\n'),
    update,
  ].filter(Boolean).join('\n\n')
  const actions = line('div', '')
  actions.className = 'report-actions'
  const copy = line('button', 'Copy report', actions)
  const download = line('button', 'Download report', actions)
  copy.type = download.type = 'button'
  const status = line('small', '')
  status.setAttribute('role', 'status')
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text)
      status.textContent = 'Private report copied.'
      report.querySelector('textarea')?.remove()
    } catch {
      if (!panel.contains(report)) return
      status.textContent = 'Select and copy your private report below.'
      const field = report.querySelector('textarea') || line('textarea', text)
      field.readOnly = true
      field.setAttribute('aria-label', 'Private report text')
      field.focus()
      field.select()
    }
  }
  download.onclick = () => {
    const file = document.createElement('a')
    file.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    file.download = 'every-lost-ship-private-report.txt'
    file.click()
    setTimeout(() => URL.revokeObjectURL(file.href), 1000)
  }
  panel.replaceChildren(report)
  if (result.publication) {
    import('./publish.js').then(({ publicationControls }) => {
      if (panel.contains(report)) publicationControls(report, result.publication)
    }).catch(() => line('small', 'Reopen this report to manage public evidence.'))
  }
}
