const share = document.querySelector('#share')
share.onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname)
    share.textContent = 'Link copied ✓'
  } catch {
    share.textContent = 'Copy the URL from your address bar'
  }
}
share.disabled = false
