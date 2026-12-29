// Only fixed action names leave this browser. No visitor identifier or page URL.
;(() => {
  const preference = 'visits-off',
    dayKey = 'last-visit-day'
  const button = document.getElementById('optout')
  const privacy =
    navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1'
  function enabled() {
    try {
      return !privacy && !localStorage.getItem(preference)
    } catch {
      return false
    }
  }
  function label() {
    if (!button) return
    const off = !enabled()
    button.textContent = privacy
      ? 'Visit counting disabled by browser'
      : off
        ? 'Allow visit counting'
        : 'Turn off visit counting'
    button.disabled = privacy
    button.setAttribute('aria-pressed', String(off))
  }
  label()
  if (button)
    button.onclick = () => {
      try {
        if (enabled()) {
          localStorage.setItem(preference, '1')
          localStorage.removeItem(dayKey)
        } else localStorage.removeItem(preference)
        label()
      } catch {
        button.textContent = 'Visit counting unavailable'
        button.disabled = true
      }
    }
  window.countVisit = (event) => {
    if (!enabled()) return
    fetch('/api/welcome/count', {
      method: 'POST',
      body: event,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      keepalive: true,
    }).catch(() => {})
  }
  if (!enabled()) return
  const path = location.pathname
  if (path === '/' || path === '/index.html') window.countVisit('landing')
  else if (path.startsWith('/wrecks/') && document.getElementById('study')) window.countVisit('investigation_open')
  try {
    const today = new Date().toISOString().slice(0, 10)
    const last = localStorage.getItem(dayKey)
    if (last && last < today) window.countVisit('return_day')
    if (today !== last) localStorage.setItem(dayKey, today)
  } catch {}
})()
