const get = (id) => document.getElementById(id)
const { id, outcome } = document.querySelector('article').dataset
const url = location.origin + '/donate/receipt/' + id
const claim = get('claim')
const form = get('claim-form')
const code = get('claim-code')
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
  get('manual-code').hidden = code.disabled = false
  useCode.hidden = true
  summary.textContent = 'Save this receipt'
  help.textContent = manualHelp
}

if (tabSecret()) {
  get('thanks').textContent = 'You helped investigate'
  get('thanks').hidden = false
  summary.textContent = 'Save without a code'
  const lead = outcome === 'lead'
  document.querySelector('.result h2').textContent = lead ? 'Your agent found a lead' : 'You helped narrow the search'
  document.querySelector('.result p').textContent = lead
    ? 'Your agent sent a source that could help answer this question. See your chat for the details.'
    : 'Your agent recorded what it checked. The question is still open.'
  document.querySelector('.controls a').textContent = 'Help another ship →'
  help.textContent = 'Sign in within seven days to find this search again in My receipts. No code needed in this tab. The public receipt stays anonymous.'
  get('manual-code').hidden = code.disabled = true
  useCode.hidden = false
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

async function post(path, body) {
  const res = await fetch('/api/donate/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Object.assign(new Error(), { status: res.status })
  return res.json()
}

function showSaved() {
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
  status.textContent = 'Saved to your account.'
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
    const { receipts } = await post('mine', {})
    if (revision !== current) return
    if (receipts.some((r) => r.id === id)) return showSaved()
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
  submit.disabled = true
  status.textContent = 'Saving…'
  try {
    const secret = code.disabled && tabSecret()
    if (code.disabled && !secret) {
      manualClaim()
      status.textContent = 'This tab lost its connection to the search. Enter the private code from your agent.'
      return
    }
    const result = await post('claim', secret ? { id, secret } : { id, claimCode: code.value.trim() })
    if (!result.claimed) throw Error()
    if (current === revision) showSaved()
  } catch (error) {
    if (current === revision) failed(error)
  } finally {
    submit.disabled = false
  }
}
