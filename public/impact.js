import { prepare } from './donate/progress.js'

const prompt = document.getElementById('prompt')
const copy = document.getElementById('copy')
const feedback = document.getElementById('feedback')

const handoff = await prepare(document.getElementById('actions').dataset.target)
document.getElementById('instructions').textContent = handoff.url
copy.hidden = false
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(prompt.textContent)
    feedback.textContent = 'Copied. Review it in a new chat before sending.'
  } catch {
    document.getElementById('preview').open = true
    const selection = window.getSelection()
    selection.selectAllChildren(prompt)
    feedback.textContent = 'Copy the highlighted prompt and paste it into your agent chat.'
  }
  handoff.watch()
})
