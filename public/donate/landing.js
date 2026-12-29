const byId = (id) => document.getElementById(id)
const prompt = byId('prompt')
const copy = byId('copy')
const status = byId('status')
const mine = byId('mine')
const entries = byId('entries')
const receipts = byId('receipts')

function count(event) {
  try {
    if (
      navigator.globalPrivacyControl ||
      navigator.doNotTrack === '1' ||
      window.doNotTrack === '1' ||
      localStorage.getItem('visits-off')
    )
      return
    fetch('/api/donate/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      keepalive: true,
      body: JSON.stringify({ event }),
    }).catch(() => {})
  } catch {
    // Browsers with blocked storage can still send a prompt.
  }
}

prompt.textContent = prompt.textContent.replace('https://everylostship.com', location.origin)
copy.hidden = receipts.hidden = false
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(prompt.textContent)
    status.textContent = 'Copied. Paste it into a new chat with your agent.'
    count('copy')
  } catch {
    const range = document.createRange()
    range.selectNodeContents(prompt)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    status.textContent = 'Copy the highlighted text, then paste it into a new chat with your agent.'
  }
}

let request
async function showMine() {
  if (!mine.open) mine.showModal()
  request?.abort()
  request = new AbortController()
  const { signal } = request
  entries.textContent = 'Checking your account…'
  try {
    const res = await fetch('/api/donate/mine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: '{}',
      signal,
    })
    if (signal.aborted) return
    if (res.status === 401) {
      entries.textContent = 'Sign in to see receipts you’ve claimed. You can still donate without an account.'
      const frame = document.createElement('iframe')
      frame.title = 'Sign in with Google'
      frame.src = '/atlas/login.html'
      window.addEventListener(
        'message',
        (e) => {
          if (e.origin === location.origin && e.source === frame.contentWindow && e.data === 'atlas-login')
            showMine()
        },
        { signal },
      )
      entries.append(frame)
      return
    }
    if (!res.ok) throw Error()
    const { receipts } = await res.json()
    if (signal.aborted) return
    entries.textContent = receipts.length
      ? 'Recent claims'
      : 'No claimed receipts yet. Open a receipt from your agent to claim it with your private code.'
    const list = document.createElement('ul')
    for (const item of receipts) {
      const li = document.createElement('li')
      const link = document.createElement('a')
      link.href = '/donate/receipt/' + item.id
      link.textContent = item.name
      li.append(link, ' · ', item.day, ' · ', item.outcome === 'lead' ? 'Lead submitted' : 'Still open')
      list.append(li)
    }
    entries.append(list)
  } catch {
    if (!signal.aborted) entries.textContent = 'Couldn’t load receipts. Close this window and try again.'
  }
}
receipts.onclick = showMine
mine.onclose = () => {
  request?.abort()
  entries.replaceChildren()
  if (location.hash === '#mine') history.replaceState(null, '', location.pathname + location.search)
}
if (location.hash === '#mine') showMine()
count('landing')

// Keep account history out of the page restored by the browser’s Back button.
window.addEventListener('pagehide', () => {
  request?.abort()
  mine.close()
  entries.replaceChildren()
})
