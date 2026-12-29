import { dateChoice } from './date-choice.js'

// Only mounted inside a saved private report. Opening the report never
// contacts a publisher or gives permission to display a reading.
export function publicationControls(report, { id, slug, ...initial }) {
  const section = document.createElement('section')
  const title = document.createElement('strong')
  const note = document.createElement('p')
  const record = document.createElement('a')
  record.href = '/wrecks/' + encodeURIComponent(slug) + '#guest-evidence'
  record.textContent = 'See the evidence on the ship record →'
  const actions = document.createElement('div')
  actions.className = 'report-actions'
  const button = document.createElement('button')
  button.type = 'button'
  const message = document.createElement('small')
  message.setAttribute('role', 'status')
  actions.append(button)
  section.append(title, note, actions, message)
  report.append(section)

  let archive
  function render({ status, predicate, day }) {
    const active = ['reported', 'corroborated', 'disputed'].includes(status)
    if (active) note.after(record)
    else record.remove()
    button.hidden = !active && status !== 'private'
    title.textContent = status === 'private' ? 'Share a date on the ship record' : 'Public evidence'
    archive?.remove()
    if (active) {
      archive = document.createElement('section')
      section.after(archive)
      dateChoice(archive, id)
      note.textContent = 'Your ' + predicate + ' date (' + day + ') is public · ' + status +
        '. Withdrawing it or removing this report from your account takes it off the site.'
      button.textContent = 'Withdraw date'
    } else if (status === 'private') {
      note.textContent = 'Allow Every Lost Ship to open the saved source and show a matching event, date and source link publicly on this site only. Your name and notes stay private. You can withdraw at any time.'
      button.textContent = 'Check and publish if matched'
    } else {
      note.textContent = status === 'withdrawn' ? 'You withdrew this date.' : 'This report is excluded from public evidence.'
    }
    button.onclick = () => submit(active ? 'withdraw' : 'publish')
  }

  async function submit(action) {
    button.disabled = true
    message.textContent = action === 'withdraw' ? 'Withdrawing…' : 'Checking the source…'
    try {
      const response = await fetch('/api/donate/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        body: JSON.stringify({ id, action }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok) {
        if ([409, 422].includes(response.status) && result.error) {
          message.textContent = result.error
          return
        }
        throw Error()
      }
      render(result)
      message.textContent = result.status === 'withdrawn' ? 'Date withdrawn.' : 'Public evidence updated.'
    } catch {
      message.textContent = 'Couldn’t confirm the change. Reopen your report to check.'
    } finally {
      button.disabled = false
    }
  }
  render(initial)
}
