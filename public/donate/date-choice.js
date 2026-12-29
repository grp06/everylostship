// Mount only after site publication. A fresh mount always starts with a
// read-only preview, including after an earlier opt-out.
export async function dateChoice(box, id) {
  async function call(fields) {
    const response = await fetch('/api/open/dates/choice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      body: JSON.stringify({ id, ...fields }),
      signal: AbortSignal.timeout(15000),
    })
    if (!fields && response.status === 404) return
    if (!response.ok) throw Error()
    return response.json()
  }

  function render({ ship, predicate, day, source, released, version, fact, license }) {
    box.innerHTML = `<strong>Open archive</strong>
      <p></p><code></code>
      <p>Only the ship, event, date, public citation and evidence status go into the archive. Your name and notes stay private.</p>
      ${released
        ? '<p>You released this date under CC0 1.0. Stopping future exports leaves it on the ship record. Earlier copies and the license are permanent.</p>'
        : '<label><input type="checkbox" required autocomplete="off"> I have the right to release this fact under <a href="https://creativecommons.org/publicdomain/zero/1.0/" rel="noreferrer" target="_blank">CC0 1.0</a>. Anyone can reuse it forever. Withdrawing the date cannot recall copies or undo the license.</label>'}
      <div class="report-actions"><button type="button">${released ? 'Stop future exports' : 'Release date to the open archive'}</button></div>
      <small role="status"></small>`
    box.querySelector('p').textContent = [ship, predicate, day].join(' · ')
    box.querySelector('code').textContent = source
    const button = box.querySelector('button')
    button.onclick = async () => {
      if (!released && !box.querySelector('input').reportValidity()) return
      button.disabled = true
      try {
        render(await call({ version, fact, license, release: !released }))
        box.querySelector('small').textContent = released ? 'Future exports stopped.' : 'Release saved.'
        box.querySelector(released ? 'input' : 'button').focus()
      } catch {
        box.querySelector('small').textContent = 'Couldn’t confirm the change. Reopen your report to check.'
      }
    }
  }

  try {
    const choice = await call()
    if (choice) render(choice)
  } catch {
    box.textContent = 'Open archive settings unavailable. Reopen your report to check.'
  }
}
