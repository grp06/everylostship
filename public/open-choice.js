// This is a separate decision from saving a receipt or sharing on the site.
export async function openChoice(id, mount) {
  const box = document.createElement('section')
  box.id = 'open-choice'
  if (document.getElementById(box.id)) return
  mount.after(box)
  const call = async (fields = {}) => {
    const response = await fetch('/api/open/choice', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: JSON.stringify({ id, ...fields }),
    })
    if (!response.ok) throw new Error()
    return response.json()
  }

  function render(choice) {
    const { ship, cause, source, released, version, license } = choice
    box.innerHTML = `<h3>Open archive</h3>
      <p class="entry"></p>
      <p>The archive includes the ship, cause, public citation and evidence status.
      Your name, receipt and report stay out. <a href="/open">How copies work</a></p>
      <form autocomplete="off">
      ${
        released
          ? '<p>Included in the open feed. Stopping future exports cannot recall earlier copies or undo the license.</p>'
          : '<label><input type="checkbox" required> I have the right to release this fact under <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>. Anyone can reuse it permanently, including in Git history.</label>'
      }
      <button type="submit">${released ? 'Stop future exports' : 'Release to the open archive'}</button>
      </form><p role="status"></p>`
    box.querySelector('.entry').textContent = [ship, cause, source].join(' · ')
    const form = box.querySelector('form')
    form.onsubmit = async (event) => {
      event.preventDefault()
      form.querySelector('button').disabled = true
      try {
        render(await call({ version, license, release: !released }))
        box.querySelector('[role=status]').textContent = released
          ? 'Removed from the live feed.'
          : 'Release saved.'
        box.querySelector('button').focus()
      } catch {
        box.querySelector('[role=status]').textContent =
          'Could not confirm this change. Reload to check before trying again.'
      }
    }
  }
  try {
    render(await call())
  } catch {
    box.textContent = 'Open archive settings unavailable. Reload to check this reading.'
  }
}
