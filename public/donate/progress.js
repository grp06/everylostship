const featured = 'ship/heathfield-1910-e840d1e83880/lead'
const minute = 60_000
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')

// The prompt gets only a public ticket. Its secret stays in this tab until
// the donor explicitly chooses to save a receipt to a signed-in account.
export async function prepare(target) {
  const base = location.origin + '/research/' + (target === featured ? 'heathfield' : target || 'one')
  const key = 'els-guest:' + (target || '')
  let session, ticket
  const box = document.getElementById('progress')
  const controller = new AbortController()
  const { signal } = controller
  function disconnect() {
    controller.abort()
    box.hidden = true
    box.removeAttribute('data-state')
    box.replaceChildren()
  }
  try {
    session = JSON.parse(sessionStorage.getItem(key))
    const age = Date.now() - session?.created
    if (session?.watching !== true || typeof session.secret !== 'string' ||
        !/^[a-f0-9]{64}$/.test(session.secret) || !(age >= 0 && age < 60 * minute)) {
      session = { secret: hex(crypto.getRandomValues(new Uint8Array(32))), created: Date.now(), watching: false }
    }
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session.secret))
    ticket = hex(new Uint8Array(hash, 0, 16))
    sessionStorage.setItem(key, JSON.stringify(session))
  } catch {
    // The agent can still file and return a receipt with a manual claim code.
    return {
      url: base, disconnect,
      watch() {
        if (signal.aborted) return
        box.hidden = false
        box.textContent = 'Live updates are unavailable in this tab. Your agent can still send you the receipt in chat.'
      },
    }
  }

  const title = document.createElement('strong')
  const note = document.createElement('p')
  const clock = document.createElement('span')
  clock.hidden = true
  clock.setAttribute('role', 'timer')
  clock.setAttribute('aria-live', 'off')
  const check = document.createElement('button')
  check.type = 'button'
  check.textContent = 'Check now'
  check.onclick = poll
  box.replaceChildren(title, clock, note, check)
  title.setAttribute('aria-live', 'polite')
  note.setAttribute('aria-live', 'polite')
  let timer, tick, stopAt, done = false, delay = 3000

  // The clock describes filing access only. Only the server can confirm
  // whether the report arrived before the deadline.
  function countdown(expires, serverDate) {
    const now = Date.parse(serverDate)
    const left = Math.min(15 * minute, expires - (Number.isFinite(now) ? now : Date.now()))
    const end = Date.now() + left
    function update() {
      const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
      clock.textContent = seconds ? 'Submission window · ' + time + ' left' : 'Checking for a report…'
      if (seconds && !document.hidden) tick = setTimeout(update, 1000)
    }
    clearTimeout(tick)
    clock.hidden = false
    update()
    // A prompt can stay open for a while before the agent connects.
    stopAt = end + minute
    if (left > 0) delay = Math.min(delay, left + 250)
  }

  function show(state, heading, detail) {
    box.hidden = false
    box.dataset.state = state
    if (state !== 'active') {
      clearTimeout(tick)
      clock.hidden = true
    }
    if (title.textContent !== heading) title.textContent = heading
    if (note.textContent !== detail) note.textContent = detail
  }

  function hideActions() {
    document.getElementById('message')?.close?.()
    document.getElementById('actions').hidden = true
  }

  function finish(data) {
    const filed = data.state === 'filed'
    let id
    if (filed) {
      id = data.receipt?.split('/').pop()
      if (!/^[a-f0-9]{32}$/.test(id) || data.receipt !== location.origin + '/donate/receipt/' + id) throw Error()
    }
    try {
      sessionStorage.removeItem(key)
      if (filed) {
        sessionStorage.setItem('els-save:' + id, session.secret)
        sessionStorage.setItem('els-open-report', id)
      }
    } catch {
      // The claim code in chat works even if storage became unavailable.
    }
    done = true
    hideActions()
    check.remove()
    if (filed) {
      const link = document.createElement('a')
      link.href = data.receipt
      link.textContent = 'Read your report →'
      box.append(link)
      show('filed', 'Your report is in', data.outcome === 'lead'
        ? target?.startsWith('impact')
          ? 'Open the receipt to see whether the reading changed the ship record.'
          : 'Your agent found a possible source. We’ll review the evidence.'
        : 'Your agent reported what it checked. That helps narrow the next search.')
      // Never pull a donor out of a dialog or another tab. The link
      // above still works if the browser prevents automatic navigation.
      if (!document.hidden && !document.querySelector('dialog[open]')) location.replace(link.href)
      return
    }
    show('expired', 'The 15-minute window closed', 'No report arrived. Stop your agent before trying again.')
    const restart = document.createElement('button')
    restart.type = 'button'
    restart.textContent = 'Try again'
    restart.onclick = () => location.reload()
    box.append(restart)
  }

  async function poll() {
    clearTimeout(timer)
    if (done || document.hidden || check.disabled) return
    check.disabled = true
    try {
      const res = await fetch('/api/donate/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
      })
      if (!res.ok) throw Error()
      const data = await res.json()
      if (signal.aborted) return
      if (data.state === 'filed' || data.state === 'expired') return finish(data)
      if (data.state === 'active') {
        hideActions()
        if (box.dataset.state !== 'active') delay = 3000
        show('active', 'Your agent is researching', 'Keep this tab open to see your report automatically. Your agent also sends a receipt in chat. Stop it separately to limit spending.')
        if (Number.isFinite(data.expires)) countdown(data.expires, res.headers.get('date'))
      } else if (data.state === 'waiting') {
        show('waiting', 'No agent connected yet', '')
      } else throw Error()
    } catch {
      if (signal.aborted) return
      show('error', 'Couldn’t check progress', 'Check your chat before sending the prompt again.')
    } finally {
      check.disabled = false
    }
    if (Date.now() < stopAt && !document.hidden) {
      timer = setTimeout(poll, delay)
      delay = Math.min(delay * 2, 30000)
    } else if (!document.hidden) {
      note.textContent = 'Automatic updates paused. Check again here or look in your chat.'
    }
  }

  function watch() {
    if (done || stopAt || signal.aborted) return
    session.watching = true
    try { sessionStorage.setItem(key, JSON.stringify(session)) } catch {}
    stopAt = Date.now() + 20 * minute
    show('checking', 'Checking progress…', '')
    document.addEventListener('visibilitychange', poll, { signal })
    window.addEventListener('pagehide', () => {
      clearTimeout(timer)
      clearTimeout(tick)
    }, { signal })
    window.addEventListener('pageshow', event => { if (event.persisted) poll() }, { signal })
    poll()
  }

  signal.addEventListener('abort', () => {
    done = true
    clearTimeout(timer)
    clearTimeout(tick)
  })
  if (session.watching) watch()
  return { url: base + '?t=' + ticket, watch, disconnect }
}
