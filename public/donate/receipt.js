const get = (id) => document.getElementById(id)
const { id } = document.querySelector('article').dataset
const url = location.origin + '/donate/receipt/' + id
const claim = get('claim')
const form = get('claim-form')
const code = get('claim-code')
const status = get('claim-status')
const login = get('login')
const retry = get('retry')
const saved = get('saved')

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
        text: 'Explore this ship’s history and donate a search with your agent.',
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
    status.textContent = 'Check the code. It may have expired or already been used.'
  } else {
    status.textContent = 'Couldn’t confirm your account. Try again.'
  }
  retry.hidden = !form.hidden || error.status === 401
}

let revision = 0
async function checkAccount() {
  const current = ++revision
  login.replaceChildren()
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
  const submit = form.querySelector('button')
  if (submit.disabled || form.hidden) return
  const current = revision
  submit.disabled = true
  status.textContent = 'Saving…'
  try {
    const result = await post('claim', { id, claimCode: code.value.trim() })
    if (!result.claimed) throw Error()
    if (current === revision) showSaved()
  } catch (error) {
    if (current === revision) failed(error)
  } finally {
    submit.disabled = false
  }
}
