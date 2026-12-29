const get = (id) => document.getElementById(id)
const { id } = document.querySelector('article').dataset
const withdraw = get('withdraw')
if (withdraw)
  withdraw.onsubmit = async (event) => {
    event.preventDefault()
    const input = get('withdraw-code')
    const message = get('withdraw-status')
    const button = withdraw.querySelector('button')
    button.disabled = true
    message.textContent = 'Withdrawing…'
    try {
      const response = await fetch('/api/impact/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        body: JSON.stringify({ id, claimCode: input.value.trim() }),
      })
      if (response.ok && (await response.json()).withdrawn) {
        input.value = ''
        location.reload()
        return
      }
      message.textContent =
        response.status === 403 ? 'Check the code on your receipt.' : 'Could not withdraw. Try again later.'
    } catch {
      message.textContent = 'Could not confirm withdrawal. Reload this receipt to check.'
    }
    button.disabled = false
  }
