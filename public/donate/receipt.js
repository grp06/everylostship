const get = (id) => document.getElementById(id)
const { id, outcome, name } = document.querySelector('article').dataset
const url = location.origin + '/donate/receipt/' + id
const claim = get('claim')
const form = get('claim-form')
const code = get('claim-code')
const keepReport = get('keep-report')
const status = get('claim-status')
const login = get('login')
const retry = get('retry')
const saved = get('saved')
const summary = claim.querySelector('summary')
const help = get('claim-help')
const manualHelp = help.textContent
const useCode = get('use-code')
const storageKey = 'els-save:' + id

// The private tab token never enters the markup or public share link.
function tabSecret() {
  try {
    const value = sessionStorage.getItem(storageKey)
    if (/^[a-f0-9]{64}$/.test(value)) return value
  } catch {
    // Guests with storage disabled can still use the code from their agent.
  }
}

function manualClaim() {
  keepReport.checked = false
  get('manual-code').hidden = code.disabled = false
  useCode.hidden = true
  summary.textContent = 'Save this receipt'
  help.textContent = manualHelp
}

let removeReport
if (tabSecret()) {
  get('thanks').textContent = 'You helped investigate'
  get('thanks').hidden = false
  summary.textContent = 'Save without a code'
  if (!document.querySelector('[data-impact], [data-answered]')) {
    const lead = outcome === 'lead'
    document.querySelector('.result h2').textContent = lead ? 'Your agent found a lead' : 'You helped narrow the search'
    document.querySelector('.result p').remove()
  }
  document.querySelector('.controls a').textContent = 'Help another ship →'
  help.textContent = 'Sign in within seven days to save this receipt. You can also keep the private report. The public link stays anonymous.'
  get('manual-code').hidden = code.disabled = true
  useCode.hidden = false
  removeReport = offerReport()
}
useCode.onclick = () => {
  manualClaim()
  code.focus()
}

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
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      body: JSON.stringify({ event }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Counting is optional even if the browser blocks storage.
  }
}

count('receipt')
get('copy-link').hidden = false
get('copy-link').onclick = async () => {
  try {
    await navigator.clipboard.writeText(url)
    get('share-status').textContent = 'Public link copied. Keep your claim code private.'
    get('manual-link').hidden = true
    count('share')
  } catch {
    const field = get('manual-link')
    field.value = url
    field.hidden = false
    field.focus()
    field.select()
    get('share-status').textContent = 'Copy this public link. Keep your claim code private.'
  }
}
if (navigator.share) {
  get('share').hidden = false
  get('share').onclick = async () => {
    try {
      await navigator.share({
        title: document.title,
        text: 'See the question an AI agent investigated for Every Lost Ship.',
        url,
      })
      count('share')
    } catch (error) {
      if (error.name !== 'AbortError') get('share-status').textContent = 'Sharing unavailable. Try Copy link.'
    }
  }
}

async function post(path, body, credentials = 'same-origin') {
  const res = await fetch('/api/donate/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials,
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Object.assign(new Error(), { status: res.status })
  return res.json()
}

// Open once on returning from a tracked search. A public link, refresh or
// return after sharing should never automatically display private notes.
function offerReport() {
  const toggle = document.createElement('button')
  toggle.id = 'show-report'
  toggle.type = 'button'
  toggle.setAttribute('aria-controls', 'private-report')
  const panel = document.createElement('div')
  panel.id = 'private-report'
  panel.setAttribute('role', 'status')
  document.querySelector('.receipt-date').append(toggle)
  const section = document.querySelector('.result')
  section.prepend(panel)
  if (!section.hasAttribute('data-impact')) section.append(document.querySelector('.stub > .profile'))
  let version = 0

  function close() {
    ++version
    panel.hidden = true
    panel.replaceChildren()
    toggle.setAttribute('aria-expanded', 'false')
    toggle.textContent = 'View private report'
  }

  async function show() {
    const current = ++version
    const secret = tabSecret()
    toggle.textContent = 'Hide private report'
    toggle.setAttribute('aria-expanded', 'true')
    panel.hidden = false
    panel.textContent = 'Loading your report…'
    try {
      if (!secret) throw Error()
      const result = await post('result', { id, secret }, 'omit')
      if (current !== version || panel.hidden) return
      if (tabSecret() !== secret || result.outcome !== outcome || !result.summary) throw Error()
      renderPrivateReport(panel, result, {
        name,
        question: document.querySelector('.question').textContent,
        day: document.querySelector('.receipt-date time').dateTime,
      })
    } catch (error) {
      if (current !== version) return
      panel.textContent = error.status === 429
        ? 'Too many requests. Try again in a minute.'
        : 'Couldn’t load the private report. Check your agent’s chat for the details.'
    }
  }
  close()
  toggle.onclick = () => panel.hidden ? show() : close()
  get('copy-link').addEventListener('click', close)
  get('share').addEventListener('click', close)
  window.addEventListener('pagehide', close)
  try {
    if (sessionStorage.getItem('els-open-report') === id) {
      sessionStorage.removeItem('els-open-report')
      show()
    }
  } catch {
    // A blocked storage operation leaves the report closed.
  }
  return () => {
    close()
    toggle.hidden = true
  }
}

function showSaved(receipt) {
  removeReport?.()
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    // The tab may no longer have storage access.
  }
  manualClaim()
  help.hidden = true
  form.hidden = true
  code.value = ''
  saved.hidden = false
  if (get('withdraw'))
    import('/open-choice.js')
      .then(({ openChoice }) => { if (claim.open && !saved.hidden) return openChoice(id, saved) })
      .catch(() => { status.textContent += ' Reload to check archive settings.' })
  status.textContent = receipt.keepReport ? 'Receipt and private report saved to your account.' : 'Receipt saved to your account.'
  if (receipt.keepReport && outcome === 'lead' && !document.querySelector('[data-impact]') &&
      document.querySelector('article a[href^="/wrecks/"]'))
    status.textContent += ' Open the report in My receipts to see if you can share a checked date.'
}

function failed(error) {
  if (error.status === 401) {
    form.hidden = true
    code.value = ''
    status.textContent = 'Sign in to save your receipt.'
    const frame = document.createElement('iframe')
    frame.title = 'Sign in with Google'
    frame.src = '/atlas/login.html'
    login.replaceChildren(frame)
  } else if (error.status === 429) {
    status.textContent = 'Too many requests. Try again in a minute.'
  } else if ([400, 403, 404, 409, 410, 422].includes(error.status) && !form.hidden) {
    code.value = ''
    status.textContent = code.disabled
      ? 'Couldn’t save from this tab. Try the private code from your agent.'
      : 'Check the code. It may have expired or already been used.'
    manualClaim()
  } else {
    status.textContent = 'Couldn’t confirm your account. Try again.'
  }
  retry.hidden = !form.hidden || error.status === 401
}

let revision = 0
async function checkAccount() {
  const current = ++revision
  login.replaceChildren()
  help.hidden = false
  retry.hidden = true
  saved.hidden = true
  code.value = ''
  form.hidden = true
  status.textContent = 'Checking your account…'
  try {
    const { receipts } = await post('mine', { id })
    if (revision !== current) return
    const receipt = receipts.find((r) => r.id === id)
    if (receipt) return showSaved(receipt)
    status.textContent = ''
    form.hidden = false
  } catch (error) {
    if (revision === current) failed(error)
  }
}
window.addEventListener('message', (e) => {
  const frame = login.querySelector('iframe')
  if (
    frame &&
    claim.open &&
    e.origin === location.origin &&
    e.source === frame.contentWindow &&
    e.data === 'atlas-login'
  ) {
    checkAccount()
  }
})
function reset() {
  ++revision
  get('open-choice')?.remove()
  keepReport.checked = false
  code.value = ''
  login.replaceChildren()
  form.hidden = saved.hidden = retry.hidden = true
  status.textContent = ''
}
claim.hidden = false
claim.ontoggle = () => (claim.open ? checkAccount() : reset())
retry.onclick = checkAccount
window.addEventListener('pagehide', () => {
  claim.open = false
  reset()
})
form.onsubmit = async (e) => {
  e.preventDefault()
  const submit = get('save-here')
  if (submit.disabled || form.hidden) return
  const current = revision
  submit.disabled = keepReport.disabled = true
  status.textContent = 'Saving…'
  try {
    const secret = code.disabled && tabSecret()
    if (code.disabled && !secret) {
      manualClaim()
      status.textContent = 'This tab lost its connection to the search. Enter the private code from your agent.'
      return
    }
    const body = secret ? { id, secret } : { id, claimCode: code.value.trim() }
    if (keepReport.checked) body.keepReport = true
    const result = await post('claim', body)
    if (!result.claimed) throw Error()
    // The donor may have closed the save form while the claim was in flight.
    // A successful save always ends guest access in this tab.
    showSaved(result)
  } catch (error) {
    if (current === revision) failed(error)
  } finally {
    submit.disabled = keepReport.disabled = false
  }
}
