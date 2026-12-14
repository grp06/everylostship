import { compare, normalize } from './evidence.js'
import { cases, studies, gaps, fields } from '../public/cases.js'

const esc = (value) =>
  String(value ?? '').replace(
    /[&"'<>]/g,
    (c) => ({ '&': '&amp;', '"': '&quot;', "'": '&#39;', '<': '&lt;', '>': '&gt;' })[c],
  )
const link = (title, url) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(title)} ↗</a>`
const byline = (e) =>
  e.github ? `<a href="/#researcher/${esc(e.github)}">@${esc(e.github)}</a>` : esc(e.alias)
export async function page(req, { one, all }, pick) {
  const { pathname } = new URL(req.url)
  const [, kind, slug, extra] = pathname.split('/')
  const finding = kind === 'finding'
  const focus =
    finding && /^[a-f0-9]{32}$/.test(slug) ? await one('SELECT * FROM notebook WHERE id=?', slug) : null
  const c = cases.find((x) => x.id === (finding ? focus?.ship : slug))
  if (!c || extra != null) return new Response('This page is unavailable.', { status: 404 })
  const rows = await all('SELECT * FROM notebook WHERE ship=? ORDER BY finished DESC', c.id)
  const tried = await all(
    "SELECT mission,COUNT(*) AS n,SUM(CASE WHEN verdict='inconclusive' THEN 1 ELSE 0 END) AS gaps FROM work w JOIN evidence e ON w.id=e.id WHERE ship=? GROUP BY w.mission",
    c.id,
  )
  const example = studies[c.id]
  const featured = !!example
  const subject = c.name.replace(/^The /, 'the ').replace(/^A /, 'a ')
  const title = focus
    ? focus.field === 'vessel' && c.date && focus.verdict !== 'challenges'
      ? `Could ${subject} be ${focus.val}?`
      : `${fields[focus.field]} · ${focus.val}`
    : featured
      ? example.title
      : c.name
  const intro = focus
    ? `${focus.github ? '@' + focus.github : focus.alias} ${focus.verdict === 'challenges' ? 'found counterevidence' : 'found a lead'} in ${focus.archive}. ${gaps[focus.gap]} to test the connection.`
    : featured
      ? example.intro
      : c.story
  const action = (mode, label, id = '') =>
    `<a class="${mode === 'extend' || mode === 'discover' ? 'cta' : 'mini'}" href="/?ship=${c.id}&amp;mode=${mode}${id ? '&amp;target=' + esc(id) : ''}#search">${label}</a>`
  const evidence = (e) => {
    const anchor = c.anchors?.find((a) => normalize(a) === e.anchor) || e.anchor
    const comparison = compare(e.field, e.val, pick(e.mission))
    const contrary = rows.some(
      (r) =>
        r.field === e.field &&
        (r.value_key !== e.value_key || (e.verdict === 'challenges') !== (r.verdict === 'challenges')),
    )
    const repeated = rows.some(
      (r) =>
        r.field === e.field &&
        r.value_key === e.value_key &&
        r.person !== e.person &&
        r.archive !== e.archive &&
        (r.finished >= e.finished ? r.role === 'blind' : e.role === 'blind') &&
        r.verdict !== 'challenges' &&
        e.verdict !== 'challenges',
    )
    return `<article class="entry">
 <div class="meta">${e.verdict === 'challenges' ? 'Counterevidence' : e.role === 'blind' ? 'Blind reading' : 'Research lead'} · Text matched</div>
 ${focus?.id === e.id ? '' : `<h3><a href="/finding/${e.id}">${fields[e.field]} · ${esc(e.val)}</a></h3>`}
 <div class="quiet">Found by ${byline(e)} · ${new Date(e.finished).toISOString().slice(0, 10)} · ${esc(pick(e.mission)?.lane)}</div>
 <p>${link(e.archive, e.record)} contains “${esc(e.val)}” alongside the clue “${esc(anchor)}”. ${esc(comparison)} ${contrary ? 'Other readings differ. Check the underlying records before drawing a conclusion.' : repeated ? 'A separate blind search returned the same value from another archive. Its instructions withheld earlier leads. The sources may still share an origin.' : 'The connection to this ship still needs testing.'}</p>
 ${e.predecessor && rows.some((r) => r.id === e.predecessor) ? `<a class="mini" href="/finding/${e.predecessor}">Earlier lead ↗</a>` : ''}
 <p><strong>Open question</strong> · ${gaps[e.gap]}</p>
 <div class="flex">${action('extend', 'Build on this clue', e.id)}${action('challenge', 'Challenge it', e.id)}</div></article>`
  }
  const editorial = featured
    ? `<section><h2>The paper trail</h2>
 ${example.sources.map(([when, source, detail, url]) => `<article class="entry"><h3>${when}</h3><p>${detail}</p>${link(source, url)}</article>`).join('')}
 <div class="note"><b>What would settle it?</b><p>${esc(example.gap)}</p></div>
 </section>`
    : ''
  const related = rows.filter((e) => e.id !== focus?.id)
  const out = `<!doctype html><html lang="en"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>${esc(title)} · Every Lost Ship</title>
 <meta name="description" content="${esc(intro)}">
 <meta property="og:title" content="${esc(title)} · Every Lost Ship"><meta property="og:description" content="${esc(intro)}">
 <meta property="og:image" content="https://everylostship.com/clipper.png"><link rel="canonical" href="https://everylostship.com${pathname}">
 <link rel="stylesheet" href="/style.css?v=2"><link rel="icon" href="/mark.svg"><script defer src="/share.js?v=3"></script></head>
 <body><header><a class="brand" href="/"><img src="/mark.svg" width="37" height="37" alt="">Every Lost Ship</a><nav><a href="/#investigations">All investigations</a><a href="/#leaderboard">Leaderboard</a><a href="/#about">How it works</a></nav><a class="log" href="/#log">My log</a></header>
 <main class="dossier"><div class="eyebrow">${esc(c.region)} · ${esc(c.type)} · ${c.year}</div>
 <h1>${esc(title)}</h1><p class="standfirst">${esc(intro)}</p>
 <div class="quiet">${focus ? `<a href="/case/${c.id}">${esc(c.name)} →</a>` : featured ? 'Project research · Proposed record match' : c.date ? 'UK Hydrographic Office · Name field blank' : 'Opening research by George Pickett'} · <button class="mini" id="share" disabled>Copy link</button></div>
 ${focus ? evidence(focus) : `<div class="flex">${action('discover', 'Investigate this case')}${action('blind', 'Try a blind search')}</div>`}
 ${editorial}
 ${
   !featured
     ? `<section><h2>${c.date ? 'The starting record' : esc(c.title)}</h2>
 ${focus ? `<p>${esc(c.story)}</p>` : ''}
 ${c.date ? `<p>${esc([c.date, ...c.details].join(' · '))}</p><p class="quiet">Dates and dimensions are transcribed clues. A missing name here does not mean the vessel is unknown elsewhere.</p>` : ''}
 ${c.id === 'queen' ? '<div class="note"><b>From the 1910 register</b><p>Look near the bottom of page 416 for official number 104238. The entry reads “350 Pa.” That is a clue to her civilian machinery. A wartime refit could have changed it.</p></div>' : ''}
 ${c.sources.map(([name, url]) => `<p>${link(name, url)}</p>`).join('')}
 ${c.claims.map(([, claim, brief]) => `<details><summary>${esc(claim)}</summary><p>${esc(brief)}</p></details>`).join('')}</section>`
     : ''
 }
 <section><h2>${focus ? 'Other clues' : 'Research log'}</h2>
 ${related.map(evidence).join('') || '<p>No other public clues yet. Look for a new record or test a competing explanation.</p>'}
 ${tried.length ? `<h3>Searches so far</h3>${tried.map((t) => `<div class="pair"><span>${esc(pick(t.mission)?.lane)}</span><span class="quiet">${t.n} ${t.n === 1 ? 'report' : 'reports'} · ${t.gaps} inconclusive</span></div>`).join('')}` : ''}
 <p class="quiet">The site checks for matching text in supported archives. A match alone cannot prove identity. Private notes stay in the contributor’s log. External archives may include sensitive details. Leave sites undisturbed.</p>
 ${focus ? '' : `<div class="flex">${action('extend', 'Follow a lead')}${action('challenge', 'Test another explanation')}</div>`}</section></main>
 <footer><a href="/#investigations">← All investigations</a><a href="/#privacy">Research and privacy</a><a href="https://github.com/grp06/everylostship">Source code ↗</a></footer></body></html>`
  return new Response(req.method === 'HEAD' ? null : out, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy':
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
