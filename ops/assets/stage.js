addEventListener('message', (event) => {
  if (
    event.origin === location.origin &&
    event.source === document.querySelector('iframe').contentWindow &&
    event.data === 'atlas-login'
  )
    location.reload()
})
