import collections from '../catalog/manifest.json' with { type: 'json' }
import contacts from '../catalog/institutions.json' with { type: 'json' }
import regions from '../catalog/regions.json' with { type: 'json' }
import { cases, fields, studies } from '../public/cases.js'
import { brief, investigations, leads, paired, reviewed } from './questions.js'
import { record } from './library.js'
import { entries, hrefFor } from './contribute.js'

const site = 'https://everylostship.com'
const example = 'atlantic-conveyor-1982-a502d70b3841'
const escape = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  )
const anchor = (url, text) => `<a href="${escape(url)}" rel="noreferrer">${escape(text)}</a>`
const join = (...parts) => parts.filter(Boolean).join(' · ')
const areaNames = new Map(regions.map(([key, label]) => [key, label]))
for (const { region } of cases) areaNames.set(region.toLowerCase().replaceAll(' ', '-'), region)

export const reportLinks = (ship) =>
  `<a class="mini cat-link" href="/reports/${escape(ship)}">Get a source report →</a>`

function contact(id) {
  const { office, guide, route, url } = contacts[id]
  return `<section id="${escape(id)}"><h3>${escape(office)}</h3><p>${escape(guide)} ${anchor(url, route + ' ↗')}</p></section>`
}

function directory(req, html) {
  const title = 'Who keeps the record?'
  const desc = 'Start with the collection that published the entry. A ship can appear in several archives.'
  return html(
    req,
    title,
    desc,
    `<article class="story">
    <div class="eyebrow">Historical corrections</div><h1>${title}</h1><p class="lede">${desc}</p>
    <p>Open a ship and choose “Get a source report”. Compare the latest record with the original evidence before sharing. You decide whether to contact anyone. Every Lost Ship sends nothing.</p>
    <div class="routes">${anchor('/reports/w:' + example, 'See the Atlantic Conveyor draft →')} ${anchor('#feed', 'Follow new findings ↓')}</div>
    <p class="quiet">For questions about historical records only. Keep locations private. Report new sites directly to the relevant heritage authority.</p>
    ${Object.keys(contacts).map(contact).join('')}
    <section id="feed"><h2>Follow new findings</h2>
    <p>Copy a link into your feed reader for the latest 50 public contributions. These are leads, including challenges. A text match can still refer to the wrong ship.</p>
    <p>${anchor('/findings.atom', 'All regions · Atom feed')}</p>
    <details><summary>Choose a region</summary><div class="routes">${[...areaNames]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([key, name]) => anchor('/findings.atom?region=' + encodeURIComponent(key), name))
      .join('')}</div></details></section>
    <p class="quiet">We checked the contact guidance on 14 December 2026. This is an independent directory. Each publisher decides how to handle suggestions.</p></article>`,
  )
}

const author = (e) => (e.github ? '@' + e.github : e.alias)
const finding = (e) =>
  join(
    e.verdict === 'challenges' ? 'Challenge' : e.verdict === 'supports' ? 'Supporting clue' : 'Lead',
    e.status === 'disputed' && 'Disputed',
    e.status === 'corroborated' && 'Matched by a blind check',
    fields[e.field],
    '“' + e.val + '”',
    e.archive,
  )
const receipts = (e) => site + '/finding/' + e.id

// Atom and reports use only the public projection. No run IDs, free-form notes,
// raw excerpts, page labels, private attempts or unpublished proposals.
function download(req, body, type, status = 200, file) {
  return new Response(req.method === 'HEAD' ? null : body, {
    status,
    headers: {
      'content-type': type + '; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      ...(file ? { 'content-disposition': 'attachment; filename="' + file + '"' } : {}),
    },
  })
}
async function feed(req, env, url) {
  const regions = url.searchParams.getAll('region')
  const key = regions[0]?.toLowerCase().replaceAll(' ', '-')
  if (regions.length && (regions.length > 1 || !areaNames.has(key)))
    return download(req, 'Choose a region from /institutions#feed.', 'text/plain', 400)
  const area = areaNames.get(key) || ''
  const self = site + '/findings.atom' + (key ? '?region=' + encodeURIComponent(key) : '')
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.alias, n.github, n.archive, n.record, n.finished, n.field, n.val,
            n.verdict, s.name, s.region
     FROM notebook n JOIN submission s ON s.id=n.id
     WHERE (?='' OR s.region=?)
     ORDER BY n.finished DESC, n.id DESC LIMIT 50`,
  )
    .bind(area, area)
    .all()
  const updated = new Date(results[0]?.finished ?? '2026-12-14T00:00:00Z').toISOString()
  return download(
    req,
    `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escape(self)}</id><title>${escape(join('Every Lost Ship', 'New findings', area))}</title>
  <author><name>Every Lost Ship</name></author><updated>${updated}</updated>
  <link rel="self" href="${escape(self)}" type="application/atom+xml"/>
  <link href="${site}/discoveries"/>
  <subtitle>Public source matches. Check the original evidence before drawing conclusions.</subtitle>
  ${results
    .map(
      (e) => `<entry>
    <id>${receipts(e)}</id><updated>${new Date(e.finished).toISOString()}</updated>
    <title>${escape(join(e.name, e.region, fields[e.field]))}</title>
    <author><name>${escape(author(e))}</name></author>
    <link href="${receipts(e)}"/><link rel="related" href="${escape(e.record)}"/>
    <summary type="text">${escape(finding(e))}</summary>
  </entry>`,
    )
    .join('\n')}
</feed>`,
    'application/atom+xml',
  )
}

// The publisher of an entry can check its own record. A geographic area
// alone is never a basis for assigning a custodian to an unrelated case.
async function material(env, ship) {
  if (!ship.startsWith('w:')) {
    const c = cases.find((item) => item.id === ship)
    if (!c) return
    const study = studies[ship]
    const refs = study ? study.sources.map(([when, label, , url]) => [join(label, when), url]) : c.sources
    return {
      title: join(c.name, c.date || c.year),
      question: study?.gap || c.title,
      summary: study?.summary || c.story,
      refs,
      ids: c.date ? ['ukho'] : [],
    }
  }
  const slug = ship.slice(2)
  const row = await record(env, slug)
  if (!row) return
  const d = JSON.parse(row.detail)
  if (d.redirect) return
  const trial = investigations.get(slug)
  const check = reviewed.get(slug)
  const lead = leads.get(slug) || paired.get(slug)
  const compare = lead ? [lead.slug === slug ? lead.related : lead.slug] : d.possible || []
  const others = (await Promise.all(compare.map((id) => record(env, id))))
    .filter(Boolean)
    .flatMap((other) => JSON.parse(other.detail).sources.map((source) => ({ source })))
  const ids = new Set()
  const refs = []
  function cite(src, related = false) {
    if (!Object.hasOwn(contacts, src.id)) return
    ids.add(src.id)
    const collection = collections[src.id]
    refs.push([
      join(
        related && 'Possible match',
        collection.title,
        collection.edition,
        src.name,
        src.date,
        src.type,
        src.cause,
      ),
      src.link || collection.url,
    ])
  }
  for (const src of d.sources || []) cite(src)
  for (const { source } of others) cite(source, true)
  refs.push(...(trial?.links || []), ...(d.links || []), ...(lead?.links || []))
  if (check?.url) refs.push(['Lloyd’s casualty returns · PDF p. ' + check.page, check.url])
  const question = lead?.outstanding || lead?.question || brief(row, d, others).question
  if (slug === example) {
    return {
      title: 'Atlantic Conveyor (1982)',
      ids: [...ids],
      refs,
      summary:
        'The October 2026 UK wreck record gives 29 May 1982. In the Board of Inquiry report, PDF page 3, paragraph 13 says the midships and stern sank under tow at 0350Z on 28 May. Lloyd’s also gives 28 May. The missile strike was on 25 May.',
      question:
        'Could you check what the 29 May date refers to? If it represents the final sinking, would you consider reviewing it against the inquiry report?',
    }
  }
  return {
    title: join(row.name, row.year),
    question,
    summary:
      trial?.summary ||
      [lead?.reason, lead?.summary].filter(Boolean).join(' ') ||
      check?.summary ||
      d.insight ||
      d.summary,
    refs,
    ids: [...ids],
  }
}

async function report(req, env, html, ship, plain) {
  const data = await material(env, ship)
  if (!data) return download(req, 'No public record found.', 'text/plain', 404)
  const { title, ids, question, refs, summary } = data
  const rows = await entries(env, ship)
  const page = site + hrefFor(ship)
  const subject = title.includes(' · ') ? title.replace(' · ', ' (') + ')' : title
  const draft = [
    'Hello,',
    'I’m comparing records for ' + subject + '.',
    summary,
    ship === 'w:' + example
      ? question
      : question.includes('?')
        ? question.slice(0, question.indexOf('?') + 1)
        : 'Could you help me check the following detail? ' + question,
    'Thanks for taking a look.',
  ].filter(Boolean)
  const sources = [
    ...refs,
    ...rows.flatMap((e) => [
      [finding(e), e.record],
      [join('Contributed by ' + author(e), new Date(e.finished).toISOString().slice(0, 10)), receipts(e)],
    ]),
    ['Every Lost Ship · Public record', page],
  ]
  const caution =
    'Historical research only. Possible matches can refer to different ships. Check primary sources before relying on a reading.'
  const credits = ids.map((id) =>
    join(collections[id].credit, collections[id].license, collections[id].licenseUrl),
  )
  const note =
    'Review the evidence and edit the draft first. Share it only if you have a specific question or correction. Nothing has been sent.'
  if (plain) {
    const text = [
      'Every Lost Ship · ' + title,
      note,
      ...ids.map((id) => join(contacts[id].office, contacts[id].guide, contacts[id].url)),
      'Unsent draft',
      ...draft,
      'Sources',
      ...sources.map(([label, url]) => label + '\n' + url),
      caution,
      ...credits,
    ]
    return download(
      req,
      text.join('\n\n') + '\n',
      'text/plain',
      200,
      'every-lost-ship-' + ship.replace(/^w:/, '') + '.txt',
    )
  }
  const path = '/reports/' + ship
  const body = `<link rel="stylesheet" href="/report-print.css" media="print">
    <article class="story"><div class="eyebrow">Unsent source report</div><h1>${escape(title)}</h1>
    <div class="report-tools"><div class="routes"><a class="cta" href="${escape(path)}.txt" download>Download text</a>
      ${anchor(hrefFor(ship), 'Back to the record')} ${anchor('/institutions', 'Collection directory')}</div>
      <p class="quiet">${escape(note)} Use your browser’s print option to save a PDF.</p></div>
    <h2>Draft for review</h2>${draft.map((line) => '<p>' + escape(line) + '</p>').join('')}
    <h2>Sources</h2><p class="quiet">${escape(caution)}</p>
    ${sources.map(([label, url]) => '<p>' + anchor(url, label + ' ↗') + '</p>').join('')}
    ${ids.length ? '<h2>Who to ask</h2>' + ids.map(contact).join('') : '<p>Check which collection holds the record before choosing a contact in the ' + anchor('/institutions', 'directory') + '.</p>'}
    ${credits.map((line) => '<p class="quiet">' + escape(line) + '</p>').join('')}</article>`
  return html(req, title + ' · Source report', note, body, { index: false })
}

export async function institutions(req, env, html) {
  const url = new URL(req.url)
  if (url.pathname === '/institutions') return directory(req, html)
  if (url.pathname === '/findings.atom') return feed(req, env, url)
  if (!url.pathname.startsWith('/reports/')) return
  const match = /^\/reports\/((?:w(?::|%3[aA]))?[a-z0-9-]{1,100})(\.txt)?$/.exec(url.pathname)
  return match
    ? report(req, env, html, decodeURIComponent(match[1]), !!match[2])
    : download(req, 'No public record found.', 'text/plain', 404)
}
