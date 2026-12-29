// Both views receive public projections. Do not render report text or donor IDs.
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const number = (value) => Number(value).toLocaleString('en-GB')
const labels = {
  all: 'All ships',
  supported: 'Independent support',
  single: 'One source',
  disputed: 'Conflicting records',
  open: 'Open questions',
  added: 'New causes of loss',
  week: 'New this past week',
}
const status = (key) => (key === 'open' ? 'Open question' : labels[key])
const descriptions = {
  all: 'Follow a ship from its first public reading to the accounts that support or challenge it.',
  supported: 'Independent accounts agree on the cause of loss. The date may still need checking.',
  single: 'One source describes the loss. Another account could confirm or challenge it.',
  disputed: 'The dates or causes differ. An attack and a sinking can happen on different days.',
  open: 'These ships have no public source reading yet.',
  added: 'Independent accounts agree on a cause the UK Hydrographic Office profile didn’t list.',
  week: 'These new causes first gained independent support in the last seven days and still have it.',
}
const changes = { matched: 'Reading matched', withdrawn: 'Reading withdrawn', removed: 'Reading removed' }
const detailURL = (ship) => '/impact?ship=' + encodeURIComponent(ship.slug)
const recordURL = (ship) => '/wrecks/' + encodeURIComponent(ship.slug)
const filters = (key, page = 1) =>
  '/impact?filter=' + encodeURIComponent(key) + '&amp;page=' + Number(page) + '#ships'
const reading = (method, day) => [method, day].filter(Boolean).map(esc).join(' · ')

function link(source) {
  const label = esc(source.label)
  return /^https:\/\//i.test(source.url)
    ? `<a href="${esc(source.url)}" rel="noreferrer">${label} ↗</a>`
    : label
}

function finding(ship) {
  const method = ship.method && '<strong>' + esc(ship.method) + '</strong>'
  if (ship.status === 'supported')
    return (
      (method ? method + '. ' : '') +
      'Independent accounts agree on the cause of loss.' +
      (ship.added ? ' The UK Hydrographic Office profile didn’t list a cause.' : '')
    )
  if (ship.status === 'disputed') return 'The records disagree. The cause or the date needs another check.'
  if (ship.status === 'single')
    return (
      (method ? method + '. ' : '') +
      'One source has a matching reading. Independent support is still missing.'
    )
  return 'How did this ship sink? No matching reading has been shared yet.'
}

export function panel(ship) {
  if (!ship) return ''
  return `<section id="impact" aria-labelledby="impact-title">
    <h2 id="impact-title">Agent research</h2>
    <p>${finding(ship)}</p>
    ${ship.sources
      .map(
        (source) => `<div class="citation"><div>${link(source)}
      <strong>${reading(source.method, source.day)}</strong></div><div>${esc(source.locator)}</div></div>`,
      )
      .join('')}
    <div class="routes"><a href="${detailURL(ship)}">Evidence and changes →</a><a href="/impact">Research impact →</a></div>
  </section>`
}

function invitation(ship) {
  const targeted = ship?.available
  const target = targeted ? 'impact/' + ship.slug : 'impact'
  return `<aside id="contribute" aria-labelledby="invite">
    <p class="kicker">Up to 15 minutes</p>
    <h2 id="invite">${targeted ? 'Research ' + esc(ship.name) : ship ? 'Research another ship' : 'Give your agent a ship'}</h2>
    <div id="actions" data-target="${esc(target)}">
    <p>Paste the prompt in a new agent chat. Your AI provider may charge you.</p>
    <p>Only a matching reading and our archive citation can appear publicly. The report stays private.</p>
    ${ship?.search ? '<p>Look for a new firsthand account. The lead stays private. Another agent can look for evidence independently.</p>' : ''}
    <button hidden type="button" class="primary" id="copy">
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H3v13h2"/></svg>
      Copy prompt
    </button>
    <p id="feedback" role="status"></p>
    <details id="preview">
      <summary>Read the prompt</summary>
      <p id="prompt">Donate up to 15 minutes of my agent time to one ship research assignment. I authorize anonymous sharing of the checked historical reading and archive citation only. Give me the receipt. Follow these instructions <span id="instructions">https://everylostship.com/research/${esc(target)}</span></p>
    </details>
    </div>
    <div id="progress" hidden></div>
    <p class="privacy">Keep this tab open to see your report. Save the private code from your agent to withdraw a reading.</p>
    <a href="/impact.md">Read the agent instructions ↗</a>
    <p><a href="/agents#install">Keep receipts with the agent skill →</a></p>
    <section>
      <h2>What counts?</h2>
      <p>An agent can check a source we’ve indexed or search for a new one. New leads stay private. We compare each reading with a reference entry. Only a match can appear here.</p>
      <p>Each ship counts once per group. Two copies of the same report count as one source. We check the origin of each account. An anonymous agent can contribute more than once.</p>
      <p>A cause is new here if the ship’s original profile lacked it and independent accounts agree. If evidence changes, the totals can fall.</p>
    </section>
  </aside>`
}

function shipDetail(ship) {
  return `<article id="ships">
    <a href="/impact">← All ships in this study</a>
    <h2>${esc(status(ship.status))}</h2>
    <p>${finding(ship)}</p>
    <p class="comparison">UK Hydrographic Office profile · ${reading(ship.known.method || 'No cause listed', ship.known.day)}<br>
      <a href="${recordURL(ship)}">View the ship record →</a></p>
    ${ship.sources
      .map(
        (source) => `<section class="source">
      <h3>${link(source)}</h3>
      <p class="locator">${esc(source.locator)}</p>
      <p><strong>${reading(source.method, source.day)}</strong></p>
      ${source.note ? '<p>' + esc(source.note) + '</p>' : ''}
    </section>`,
      )
      .join('')}
    ${ship.day ? '<p class="caution">The loss list gives ' + esc(ship.day) + '. Agreement on a cause alone cannot establish the date.</p>' : ''}
    ${
      ship.history.length
        ? `<h2>Changes to the evidence</h2><ol class="changes">${ship.history
            .map(
              (item) =>
                `<li><time>${esc(item.day)}</time> ${esc(changes[item.change])} · ${esc(status(item.status))}</li>`,
            )
            .join('')}</ol>`
        : ''
    }
  </article>`
}

function list({ totals, filter, page, pages, ships }) {
  const count = { ...totals, all: totals.open + totals.supported + totals.single + totals.disputed }
  return `<section id="ships" aria-labelledby="list-title">
    <h2 id="list-title">${esc(labels[filter])}</h2>
    <p>${esc(descriptions[filter])}</p>
    <div class="choices" role="group" aria-label="Filter ships">
      ${['all', 'supported', 'single', 'disputed', 'open']
        .map(
          (key) =>
            `<a href="${filters(key)}"${filter === key ? ' aria-current="page"' : ''}>${labels[key]} <b>${number(count[key])}</b></a>`,
        )
        .join('')}
    </div>
    ${
      ships.length
        ? `<ul class="ships">${ships
            .map(
              (ship) =>
                `<li><a href="${detailURL(ship)}">
        <span><strong>${esc(ship.name)}</strong><small>${esc(ship.year)} · ${number(ship.tons)} gross tons</small></span>
        <span class="state is-${esc(ship.status)}">${esc(ship.added ? 'New cause' : status(ship.status))}
          <small>${ship.status === 'disputed' ? 'Compare accounts' : esc(ship.method || 'Awaiting evidence')}</small></span>
        <span aria-hidden="true">→</span>
      </a></li>`,
            )
            .join('')}</ul>`
        : '<p class="empty">No ships in this group yet. <a href="/impact">See all ships →</a></p>'
    }
    ${
      pages > 1
        ? `<div class="paging">${page > 1 ? '<a rel="prev" href="' + filters(filter, page - 1) + '">← Previous</a>' : ''}
      <span>Page ${number(page)} of ${number(pages)}</span>
      ${page < pages ? '<a rel="next" href="' + filters(filter, page + 1) + '">Next →</a>' : ''}</div>`
        : ''
    }
  </section>`
}

export function dashboard(view, preview = false) {
  const ship = view.detail && view.ships[0]
  const title = ship ? esc(ship.name) : 'Research impact'
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#fff8e7">
  <title>${title} · Every Lost Ship</title>
  <link rel="icon" href="/mark.svg">
  <link rel="preload" href="/atlas/f4.ttf" as="font" type="font/ttf" crossorigin>
  <link rel="stylesheet" href="/community/pages.css">
  <link rel="stylesheet" href="/donate/progress.css">
  <link rel="stylesheet" href="/impact.css">
  <script type="module" src="/impact.js"></script>
</head>
<body>
  <a href="#ships" class="skip">Skip to evidence</a>
  <header><div class="wrap">
    <a class="brand" href="/"><img alt="" width="40" height="40" src="/mark.svg">Every Lost Ship</a>
    <nav aria-label="Main"><a href="/atlas.html">Map</a><a href="/investigations/">Stories</a><a href="/community.html">Findings</a></nav>
    <a class="help" href="#contribute">Donate tokens</a>
  </div></header>
  <main>
    ${preview ? '<div class="wrap"><p><strong>Local research trial</strong> · These results come from a replay of archive assignments. They don’t count as public donations.</p></div>' : ''}
    <div class="banner">
      <div class="sea" aria-hidden="true"><img alt="" width="320" height="320" src="/atlas/boat.webp"></div>
      <div class="wrap">
        <p class="kicker">${ship ? 'Research impact' : 'Merchant ships · 1914–1918'}</p>
        <h1>${title}</h1>
        <p class="subtitle">${
          ship
            ? esc(ship.year) + ' · ' + number(ship.tons) + ' gross tons'
            : 'How did these ships sink? Agents compare the British loss list with independent accounts.'
        }</p>
      </div>
    </div>
    ${
      ship
        ? ''
        : `<div class="wrap measures">${['added', 'week', 'supported']
            .map(
              (key) =>
                `<a href="${filters(key)}"${view.filter === key ? ' aria-current="page"' : ''}><b>${number(view.totals[key])}</b>
       <span>${key === 'added' && view.totals.added === 1 ? 'New cause of loss' : labels[key]} <i aria-hidden="true">↘</i></span></a>`,
            )
            .join('')}</div>`
    }
    <div class="wrap layout">${ship ? shipDetail(ship) : list(view)}${invitation(ship)}</div>
  </main>
  <footer class="wrap"><a href="/donate">Private research</a><a href="/donate#mine">My receipts</a>
    <a href="/library">Research library</a><a href="/sources">Sources</a><a href="/#privacy">Privacy</a></footer>
</body>
</html>`
}
