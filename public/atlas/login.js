'use strict'
const root = document.getElementById('login')
function fail() {
  root.textContent = 'Sign-in unavailable. Check your connection and reopen this window.'
}
async function send(route, body = {}) {
  const res = await fetch('/api/auth/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
  })
  if (!res.ok) throw Error()
  return res.json()
}
async function start() {
  const { clientId, nonce } = await send('challenge')
  await new Promise((ok, no) => {
    const script = document.createElement('script')
    script.onload = ok
    script.onerror = no
    script.src = 'https://accounts.google.com/gsi/client'
    document.head.append(script)
  })
  root.textContent = ''
  google.accounts.id.initialize({
    client_id: clientId,
    nonce,
    auto_select: false,
    callback: async ({ credential }) => {
      try {
        await send('google', { credential })
        parent.postMessage('atlas-login', location.origin)
      } catch {
        fail()
      }
    },
  })
  google.accounts.id.renderButton(root, {
    type: 'standard',
    text: 'signin_with',
    width: Math.min(innerWidth - 4, 340),
  })
}
start().catch(fail)
