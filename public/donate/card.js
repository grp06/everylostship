import { searches } from '../welcome/searches.js'

// Only static markup is inserted. All question and agent content is assigned as text.
export function mountActions() {
  document.getElementById('actions').innerHTML = `
    <p class="terms">15 min · No sign-in · AI costs may apply</p>
    <p id="status" role="status"></p>
    <div class="buttons">
      <button class="solid" id="copy">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="13" rx="2"/><path d="M6 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v2"/></svg>
        Copy prompt
      </button>
      <a id="open" class="outline">Open in Codex <span aria-hidden="true">↗</span></a>
      <button id="handoff">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V2m-5 5 5-5 5 5M7 10H3v12h18V10h-4"/></svg>
        Send to another device
      </button>
    </div>
    <div class="tools">
      <button id="preview" aria-haspopup="dialog">Preview prompt</button>
      <span>Private report · Anonymous receipt</span>
    </div>
    <input id="manual-link" readonly aria-label="Link to this question" hidden />
    <button id="select-prompt" hidden>Trouble pasting? Select the text</button>
    <dialog id="message" aria-labelledby="prompt-title">
      <form method="dialog"><button aria-label="Close preview">×</button></form>
      <h2 id="prompt-title">Review the prompt</h2>
      <div class="scroll">
        <div id="prompt" tabindex="0"></div>
        <p id="selection" role="status"></p>
        <p>Send this in a new chat with a web-enabled agent. Only you can stop it or limit its spending. We accept a report for 15 minutes after it connects.</p>
        <p>The report stays private for review. An anonymous receipt shows the question, date and outcome.</p>
      </div>
      <div class="buttons"><button class="solid" id="preview-copy">Copy prompt</button><button id="back">Back</button></div>
    </dialog>`
}

export function showChart(id) {
  const chart = document.getElementById('chart')
  const item = searches.find(s => s.id === id)
  if (!item) {
    chart.hidden = true
    return
  }
  const code = id.split('/')[1]
  const url = new URL('/atlas.html', location.origin)
  url.search = new URLSearchParams({ lat: item.lat, lon: item.lon, radiusKm: 25, place: code })
  chart.href = url.href
  chart.setAttribute('aria-label', 'Explore ' + item.place + ' within 25 km on the atlas')
  chart.querySelector('img').src = '/welcome/' + code.slice(3) + '.webp'
  chart.querySelector('strong').textContent = item.place
  chart.querySelector('em').textContent = item.water
  chart.classList.toggle('label-above', !!item.labelAbove)
  chart.hidden = false
}
