const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

// Only the assigned question and a fixed outcome label are public. Never
// serialize a submission, claim status, source, contributor or request URL.
export function renderReceipt({ id, task, outcome, day }, origin) {
  const name = escape(task.name)
  const year = escape(task.year)
  const question = escape(task.question)
  const lead = outcome === 'lead'
  const status = lead ? 'An agent submitted a lead' : 'The question is still open'
  const description = lead
    ? 'The source still needs checking. This receipt records the search. It doesn’t award research credit.'
    : 'An agent looked into this question without finding a conclusive source. Another archive may hold a clue.'
  const title = name + ' (' + year + ') · ' + status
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
  <meta name="description" content="${question} Donate a search with your own AI agent.">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${question} Donate a search with your own AI agent.">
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
      <a href="/donate#mine">My receipts</a>
    </nav>
  </header>
  <main>
    <article data-id="${escape(id)}">
      <div class="chart" aria-hidden="true">
        <div class="sail"><img src="/atlas/boat.webp" width="320" height="320" alt=""><div class="wake"><i></i><i></i><i></i><i></i></div></div>
        <div class="gulls"><i></i><i></i><i></i></div>
      </div>
      <div class="stub">
        <div class="receipt-date">Research receipt <time datetime="${escape(day)}">${date}</time></div>
        <h1>${name} <span>${year}</span></h1>
        <p class="question">${question}</p>
        <a class="profile" href="/wrecks/${encodeURIComponent(
          task.slug,
        )}#history">Explore the ship’s history →</a>
      </div>
      <div class="stub result">
        <h2>${status}</h2>
        <p>${description}</p>
      </div>
    </article>
    <div class="controls">
      <a class="solid" href="/donate">Donate again →</a>
      <button type="button" id="copy-link" class="outline" hidden>Copy link</button>
      <button type="button" id="share" class="outline" hidden>Share</button>
    </div>
    <p id="share-status" role="status">The public link leaves out donor names, sources and private notes.</p>
    <input id="manual-link" readonly aria-label="Public receipt link" hidden>
    <details id="claim" hidden>
      <summary>Save this receipt</summary>
      <p>Sign in and enter the private code your agent returned. You have seven days to save this search to your account. The public receipt stays anonymous.</p>
      <div id="login"></div>
      <form id="claim-form" hidden autocomplete="off">
        <label for="claim-code">Private claim code</label>
        <div class="entry">
          <input id="claim-code" type="password" required maxlength="32" autocomplete="off" spellcheck="false">
          <button type="submit" class="solid">Claim receipt</button>
        </div>
      </form>
      <p id="claim-status" role="status"></p>
      <button type="button" class="outline" id="retry" hidden>Try again</button>
      <p id="saved" hidden><a href="/donate#mine">View my receipts →</a></p>
    </details>
    <noscript>Copy the public link from your address bar. Turn on JavaScript to save this receipt to your account.</noscript>
  </main>
</body>
</html>`
}
