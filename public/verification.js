export const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function matches(filter, source, status, text) {
  return (!filter.source || filter.source === source) && (!filter.status || filter.status === status) &&
    normalize(filter.q).trim().split(/\s+/).every((word) => text.includes(word))
}

if (typeof document !== 'undefined') {
  const form = document.querySelector('#queue form')
  const rows = document.querySelectorAll('#queue li')
  function update() {
    const filter = Object.fromEntries(new FormData(form))
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filter)) if (value.trim()) params.set(key, value.trim())
    let count = 0
    for (const row of rows) {
      const { source, status, search } = row.dataset
      row.hidden = !matches(filter, source, status, search)
      if (!row.hidden) count++
    }
    document.querySelector('#count').textContent = count
    document.querySelector('#empty').hidden = count > 0
    history.replaceState(null, '', '/verify' + (params.size ? '?' + params : '') + location.hash)
  }
  form.addEventListener('input', update)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    update()
    document.querySelector('#queue .summary').scrollIntoView({ block: 'nearest' })
  })
  document.querySelector('#reset').addEventListener('click', (event) => {
    event.preventDefault()
    for (const field of form.querySelectorAll('input, select')) field.value = ''
    update()
    form.elements.q.focus()
  })
}
