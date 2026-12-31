import { nextCoast } from '../../public/welcome/searches.js'

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

// Only the question, outcome and optional public impact status appear. Never
// serialize a submission, claim status, source, contributor or request URL.
export function renderReceipt({ id, task, outcome, day, impact, answer, record, next }, origin) {
  const name = escape(task.name)
  const year = task.year ? escape(task.year) : ''
  const profile = task.profile
  const link = profile === '/folio' ? 'Open the document reader' : profile.startsWith('/atlas.html') ? 'Explore the map'
    : profile.startsWith('/investigations/') ? 'Read the story' : 'View the ship record'
  const isCoast = task.id?.startsWith('place/') && task.id.endsWith('/wreck')
  const isShipMission = task.id?.startsWith('ship/') && task.id.split('/').length === 3
  const skip = isShipMission ? '?skip=' + encodeURIComponent(task.id.split('/')[2]) : ''
  const question = escape(task.question)
  const lead = outcome === 'lead'
  const status = answer ? 'Question answered'
    : impact ? (impact.active ? 'Your agent added a source reading' : 'Reading removed')
    : lead ? 'An agent submitted a lead' : 'The question is still open'
  const description = answer ? 'The archive now has a reviewed answer to this question.' : impact ? impact.text : task.reading && lead
    ? 'This lead is private. Only matching, explicitly shared readings appear on a ship’s record.'
    : lead
    ? 'The agent found a possible source. The evidence is still unconfirmed.'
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
  <link rel="icon" href="/welcome/sail.svg">
  <link rel="preload" href="/fonts/Newsreader-Medium.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/donate/design.css">
  <link rel="stylesheet" href="/donate/receipt.css">
  <link rel="stylesheet" href="/donate/report.css">
  <script defer src="/donate/menu.js"></script>
  <script defer src="/donate/report.js"></script>
  <script type="module" src="/donate/receipt.js"></script>
  ${impact?.active ? '<script type="module" src="/impact-withdraw.js"></script>' : ''}
</head>
<body>
    <a class="skip" href="#main">Skip to content</a>
    <header>
      <div class="wrap">
        <a class="brand" href="/"><img src="/welcome/sail.svg" alt="" width="38" height="33" />Every Lost Ship</a>
        <button id="toggle" aria-controls="menu" aria-expanded="false" aria-label="Menu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20M2 12h20M2 19h20" /></svg>
        </button>
        <nav id="menu">
          <a href="/#how">How it works</a>
          <a href="/community.html">Findings</a>
          <a href="/atlas.html">Atlas</a>
          <a href="/wrecks" id="lookup"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>Search</a>
        </nav>
      </div>
    </header>
  <main id="main" class="wrap">
    <div class="receipt">
        <article data-id="${escape(id)}" data-outcome="${lead ? 'lead' : 'unresolved'}" data-name="${name}">
      <div class="stub result"${task.reading ? ' data-impact' : ''}${answer ? ' data-answered' : ''}>
        <div class="receipt-date"><span>Research receipt</span> · <time datetime="${escape(day)}">${date}</time></div>
        <h1>${status}</h1>
        <p class="outcome">${escape(description)}</p>
        <div class="subject"><span id="thanks" hidden></span> ${name}${year ? ' · <span>' + year + '</span>' : ''}</div>
        <p class="question">${question}</p>
        <a class="profile" href="${escape(profile)}">${link} →</a>
        ${task.reading ? '<a class="profile" href="/impact?ship=' + escape(task.slug) + '">Follow the evidence →</a>' : ''}
      </div>
      ${answer ? `<div class="next">
        <h3>What the records show</h3>
        <p>${escape(answer.answer)}</p>
        <a class="profile" href="/wrecks/${escape(answer.slug)}#discoveries">Read the reviewed evidence →</a>
      </div>` : task.reading ? '' : `<div class="next">
        <h3>What happens next?</h3>
        <p>${lead
          ? 'Reviewers check the source against the historical record. Revisit this receipt for a published answer or save it to follow review in My receipts.'
          : 'Reviewers can use the search notes to see which sources were checked and where to look next.'}</p>
      </div>`}
    ${next ? `<section class="continue-ship">
      <h2>Continue investigating ${escape(record.name)}</h2>
      ${answer ? '' : `<a href="/wrecks/${escape(record.slug)}#discoveries">Read the evidence →</a>`}
      <a href="/donate?target=ship/${escape(record.slug)}/${escape(next.id)}">${escape(next.question)} →</a>
    </section>` : isShipMission ? `<section class="continue-ship">
      <a href="/wrecks/${escape(task.slug)}${skip}#research">Explore other questions about ${name} →</a>
    </section>` : ''}
    </article>
    <aside aria-label="Save and share">
    <details id="claim" hidden>
      <summary>Save this receipt</summary>
      <p id="claim-help">Find this search again in My receipts. Sign in and use the private code from your agent within seven days. The public receipt stays anonymous.</p>
      <div id="login"></div>
      <form id="claim-form" hidden autocomplete="off">
        <div id="manual-code">
          <label for="claim-code">Private claim code</label>
          <input id="claim-code" type="password" required maxlength="32" autocomplete="off" spellcheck="false">
        </div>
        <label class="keep" for="keep-report">
          <input id="keep-report" type="checkbox" autocomplete="off" aria-describedby="keep-help">
          <span>Keep the private report in My receipts</span>
        </label>
        <p id="keep-help">Saving ends guest access in this tab. Check this box to reopen the report later. You can remove it from your account anytime. The archive keeps the original for review.</p>
        <button id="save-here" type="submit" class="solid">Save to my receipts</button>
        <button id="use-code" type="button" hidden>Use a private code instead</button>
      </form>
      <p id="claim-status" role="status"></p>
      <button type="button" class="outline" id="retry" hidden>Try again</button>
      <p id="saved" hidden><a href="/donate#mine">View my receipts →</a></p>
    </details>
    ${impact?.active ? `<details>
      <summary>Withdraw this reading</summary>
      <p>This removes your reading from the public record. The anonymous receipt and a dated change remain. Use the private code from your agent, even after the seven-day sign-in window.</p>
      <form id="withdraw">
        <label for="withdraw-code">Private code</label>
        <div class="entry">
          <input id="withdraw-code" type="password" autocomplete="off" required maxlength="32" spellcheck="false">
          <button type="submit" class="outline">Withdraw reading</button>
        </div>
        <p id="withdraw-status" role="status"></p>
      </form>
    </details>` : ''}
    <section class="public">
      <h2>Share the public receipt</h2>
    <div class="controls">
      <button type="button" id="copy-link" class="outline" hidden>Copy public link</button>
      <button type="button" id="share" class="outline" hidden>Share</button>
    </div>
    <p id="share-status" role="status">Anyone with this link can see the question and outcome. ${impact ? 'The donor stays anonymous and notes stay private. Shared readings cite the public archive.' : 'This receipt keeps the donor’s name, sources and notes private.'}</p>
    <input id="manual-link" readonly aria-label="Public receipt link" hidden>
    </section>
    <div class="again">
      <h2>Keep investigating</h2>
      ${isCoast ? '<a href="/donate?target=' + escape(task.id) + '">Search this area again →</a>' : ''}
      <a href="${task.id?.startsWith('impact/') ? '/impact#contribute' : isCoast ? nextCoast(task.id) : '/donate'}">${isCoast ? 'Choose another coast' : 'Donate again'} →</a>
    </div>
    </aside>
    </div>
    <noscript>Copy the public link from your address bar. Turn on JavaScript to save this receipt to your account.</noscript>
  </main>
  <footer class="wrap">
    <a href="/donate">More ways to help</a>
    <a href="/donate#mine">My receipts</a>
    <a href="/atlas.html#logbook">My logbook</a>
    <a href="/#privacy">Privacy</a>
  </footer>
</body>
</html>`
}
