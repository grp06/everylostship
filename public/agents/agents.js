function reset() {
  for (const status of document.querySelectorAll('[role=status]')) status.textContent = ''
}

document.querySelector('fieldset').addEventListener('change', reset)
for (const button of document.querySelectorAll('[data-copy]')) {
  const source = document.getElementById(button.dataset.copy)
  const status = button.nextElementSibling
  button.hidden = false
  button.addEventListener('click', async () => {
    reset()
    try {
      await navigator.clipboard.writeText(source.textContent)
      status.textContent = source.id === 'command' ? 'Copied for your terminal.' : 'Copied for your chat.'
    } catch {
      const selection = window.getSelection()
      selection.selectAllChildren(source)
      status.textContent = 'Copy the highlighted text manually.'
    }
  })
}
