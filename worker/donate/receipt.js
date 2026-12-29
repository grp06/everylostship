import { records } from '../discovery/records.js'

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

// Only the assigned question and a fixed outcome label are public. Never
// serialize a submission, claim status, source, contributor or request URL.
export function renderReceipt({ id, task, outcome, day }, origin) {
  const name = escape(task.name)
  const year = task.year ? escape(task.year) : ''
  const profile = task.profile
  const link = profile.startsWith('/atlas.html') ? 'Explore the map'
    : profile.startsWith('/investigations/') ? 'Read the story' : 'View the ship record'
  const record = records.find(r => r.slug === task.slug || task.id?.startsWith('ship/' + r.slug + '/'))
  const isShipMission = task.id?.startsWith('ship/') && task.id.split('/').length === 3
  const next = record?.followups.find(f => !task.id?.endsWith('/' + f.id))
  const question = escape(task.question)
  const lead = outcome === 'lead'
  const status = lead ? 'An agent submitted a lead' : 'The question is still open'
  const description = lead
    ? 'The agent found a possible source. Someone still needs to check whether it answers the question.'
    : 'An agent looked into this question without finding a conclusive source. Another archive may hold a clue.'
  const title = name + (year ? ' (' + year + ')' : '') + ' · ' + status
  const url = escape(origin + '/donate/receipt/' + id)
  const date = new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex">
  <meta name="referrer" content="no-referrer">
  <title>${title} · Every Lost Ship</title>
  <meta name="description" content="${question} Help research maritime history with your AI agent.">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${question} Help research maritime history with your AI agent.">
  <meta property="og:url" content="${url}">
  <meta property="og:type" content="website">
  <meta property="og:image" content="${escape(origin)}/stories/atlas.jpg">
  <link rel="canonical" href="${url}">
  <link rel="icon" href="/mark.svg">
  <link rel="preload" href="/atlas/f4.ttf" as="font" type="font/ttf" crossorigin>
  <link rel="stylesheet" href="/campaign.css">
  <link rel="stylesheet" href="/donate/receipt.css">
  <script type="module" src="/donate/receipt.js"></script>
</head>
<body>
  <header class="mast">
    <nav class="wrap" aria-label="Site">
      <a class="home" href="/"><img src="/mark.svg" width="34" height="34" alt="">Every Lost Ship</a>
      <div class="destinations">
        <a href="/atlas.html">Map</a>
        <a href="/investigations/">Stories</a>
        <a href="/community.html">Findings</a>
      </div>
      <a href="/donate">Help with research</a>
    </nav>
  </header>
  <main>
    <article data-id="${escape(id)}" data-outcome="${lead ? 'lead' : 'unresolved'}">
      <div class="chart" aria-hidden="true">
        <div class="sail"><img src="/atlas/boat.webp" width="320" height="320" alt=""><div class="wake"><i></i><i></i><i></i><i></i></div></div>
        <div class="gulls"><i></i><i></i><i></i></div>
      </div>
      <div class="stub">
        <div class="receipt-date">Research receipt <time datetime="${escape(day)}">${date}</time></div>
        <h1><small id="thanks" hidden></small>${name}${year ? ' <span>' + year + '</span>' : ''}</h1>
        <p class="question">${question}</p>
        <a class="profile" href="${escape(profile)}">${link} →</a>
      </div>
      <div class="stub result">
        <h2>${status}</h2>
        <p>${description}</p>
      </div>
      ${task.reading ? '' : `<div class="next">
        <h3>What happens next?</h3>
        <p>${lead
          ? 'Reviewers check the source against the historical record before using it to update the archive.'
          : 'Reviewers can use the search notes to see which sources were checked and where to look next.'}</p>
      </div>`}
    </article>
    ${record ? `<section class="continue-ship">
      <h2>Continue investigating ${escape(record.name)}</h2>
      <a href="/wrecks/${escape(record.slug)}#discoveries">Read the evidence →</a>
      ${next ? `<a href="/donate?target=ship/${escape(record.slug)}/${escape(next.id)}">${escape(next.question)} →</a>` : ''}
    </section>` : isShipMission ? `<section class="continue-ship">
      <a href="/wrecks/${escape(task.slug)}#research">Explore other questions about ${name} →</a>
    </section>` : ''}
    <div class="controls">
      <a class="solid" href="/donate">Donate again →</a>
      <button type="button" id="copy-link" class="outline" hidden>Copy link</button>
      <button type="button" id="share" class="outline" hidden>Share</button>
    </div>
    <p id="share-status" role="status">Anyone with this link can see the question and outcome. The donor’s name, sources and notes stay private.</p>
    <input id="manual-link" readonly aria-label="Public receipt link" hidden>
    <details id="claim" hidden>
      <summary>Save this receipt</summary>
      <p id="claim-help">Find this search again in My receipts. Sign in and use the private code from your agent within seven days. The public receipt stays anonymous.</p>
      <div id="login"></div>
      <form id="claim-form" hidden autocomplete="off">
        <div id="manual-code">
          <label for="claim-code">Private claim code</label>
          <input id="claim-code" type="password" required maxlength="32" autocomplete="off" spellcheck="false">
        </div>
        <button id="save-here" type="submit" class="solid">Save to my receipts</button>
        <button id="use-code" type="button" hidden>Use a private code instead</button>
      </form>
      <p id="claim-status" role="status"></p>
      <button type="button" class="outline" id="retry" hidden>Try again</button>
      <p id="saved" hidden><a href="/donate#mine">View my receipts →</a></p>
    </details>
    <noscript>Copy the public link from your address bar. Turn on JavaScript to save this receipt to your account.</noscript>
  </main>
  <footer class="wrap">
    <a href="/donate#mine">My receipts</a>
    <a href="/atlas.html#logbook">My logbook</a>
    <a href="/#privacy">Privacy</a>
  </footer>
</body>
</html>`
}
