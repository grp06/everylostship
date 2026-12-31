import { prepare } from './progress.js'

const byId = (id) => document.getElementById(id)
export function count(event) {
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
      redirect: 'error',
      keepalive: true,
      body: JSON.stringify({ event }),
    }).catch(() => {})
  } catch {
    // Browsers with blocked storage can still send a prompt.
  }
}

function invitation(task) {
  if (task?.id.endsWith('/wreck')) return task.question + ' ' + (task.region ? task.region + '. ' : '') + task.context
  if (!task) return 'Help me investigate one open question about a shipwreck.'
  return 'Help me investigate this question about ' + task.name + '. ' + task.question
}

// Both entry points use the same public link and private, tab-bound progress ticket.
export async function connectPrompt(target, task) {
  const prompt = byId('prompt')
  const copy = byId('copy')
  const status = byId('status')
  const selectPrompt = byId('select-prompt')
  const handoff = byId('handoff')
  const manual = byId('manual-link')
  const { url, watch, disconnect } = await prepare(target)
  const automatic = target === 'verify/next'
  prompt.textContent = [
    automatic ? 'Help me check one open question independently. Use only the assignment returned at start.'
      : invitation(task),
    'Spend up to 15 minutes searching public archives. Submit a private report to Every Lost Ship and tell me what you find. Use the instructions below.',
    url,
  ].join('\n\n')
  const shareURL = location.origin + '/donate' + (target ? '?target=' + target : '')
  byId('open').href = 'codex://threads/new?prompt=' + encodeURIComponent(prompt.textContent)

  const dialog = byId('message')
  const selection = byId('selection')
  const preview = byId('preview')
  let disposed = false
  function reveal() {
    if (!dialog.open) dialog.showModal()
    prompt.scrollIntoView({ block: 'nearest' })
  }
  preview.onclick = () => {
    selection.textContent = ''
    reveal()
  }
  byId('back').onclick = () => dialog.close()
  function highlightPrompt() {
    reveal()
    window.getSelection()?.selectAllChildren(prompt)
    selection.textContent = 'Copy the selected prompt, then paste it into a new chat.'
    selectPrompt.hidden = true
  }
  selectPrompt.onclick = highlightPrompt
  function copied() {
    status.textContent = 'Copied. Nothing has started yet. Paste into a new agent chat and press send.'
    status.scrollIntoView({ block: 'nearest' })
    selectPrompt.hidden = false
    watch()
  }
  copy.onclick = byId('preview-copy').onclick = async () => {
    manual.hidden = true
    try {
      await navigator.clipboard.writeText(prompt.textContent)
      if (disposed) return
      if (dialog.open) dialog.close()
      copied()
      count('copy')
    } catch {
      if (!disposed) highlightPrompt()
    }
  }
  prompt.oncopy = () => {
    setTimeout(() => {
      if (disposed) return
      if (dialog.open) dialog.close()
      copied()
    }, 0)
  }

  byId('open').onclick = () => {
    manual.hidden = true
    selectPrompt.hidden = true
    status.textContent = 'Review and send the prompt in the desktop app. If nothing opens, use Copy prompt.'
    count('handoff')
    watch()
  }
  handoff.onclick = async () => {
    selectPrompt.hidden = true
    status.textContent = ''
    manual.hidden = true
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url: shareURL })
        if (disposed) return
        status.textContent = 'Open the link on your other device to start there and receive your private report.'
        status.scrollIntoView({ block: 'nearest' })
        count('handoff')
        return
      } catch (error) {
        if (error.name === 'AbortError') return
      }
    }
    if (disposed) return
    try {
      await navigator.clipboard.writeText(shareURL)
      if (disposed) return
      status.textContent = 'Link copied. Open it on your computer to start there and receive your report.'
      count('handoff')
    } catch {
      if (disposed) return
      manual.value = shareURL
      manual.hidden = false
      manual.focus()
      manual.select()
      status.textContent = 'Copy this link to open the page on another device.'
    }
  }
  return () => {
    disposed = true
    disconnect()
  }
}
