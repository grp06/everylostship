// Synthetic community responses only on a loopback preview. Nothing here is shipped to public/.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { stories } from '../worker/stories.js'

const researchers = ['Mara Vale', 'Elias Reed', 'Isla North', 'Tomás Hale', 'Noor Bell', 'Asha Lin'].map(
  (name, i) => ({
    name,
    handle: ['q7L2kfN9', 'uC6nJ5Pt', 'F4hZ2YQ8', 'W3s9rDKx', 'M9RqJr6c', 'vY48fWQP'][i],
    visibility: 'public',
    anonymous: false,
  }),
)
const library = JSON.parse(readFileSync('public/data/library.json'))
const ref = (label, url) => ({ label, url, visibility: 'public' })
const work = [
  [
    'source',
    'Margaret Smith',
    '1978-248c9ace41ac',
    'English Channel',
    'The missing entry for Margaret Smith',
    'The annual index points to page 101. The casualty entry is on the scan numbered 94, under the vessel’s full name.',
    'Lloyd’s return · p. 94',
    12,
    'Original casualty return added with a page reference that readers can verify.',
  ],
  [
    'correction',
    'Salem',
    '1980-9b3210a829ae',
    'West Africa',
    'Two dates for the loss of Salem',
    'The court account and the casualty return place the loss on different days. Both dates now appear in the research record.',
    'Lloyd’s return · p. 10',
    8,
    'Two conflicting sources were documented. The date is still open to review.',
  ],
  [
    'identification',
    'Pool Fisher',
    '1979-617e50834603',
    'English Channel',
    'Matching the inquiry to Pool Fisher',
    'The parliamentary answer names the ship and the casualty. It connects the published inquiry to the return.',
    'Lloyd’s return · p. 53',
    15,
    'Two records were matched to the same vessel using identity evidence.',
  ],
  [
    'discovery',
    'Amoco Cadiz',
    '1978-41536de36a7c',
    'Brittany',
    'A second account of the grounding',
    'The incident report describes how the tanker ran aground. It supplies a sequence of events missing from the brief return.',
    'Lloyd’s return · p. 9',
    18,
    'New incident details were documented independently.',
  ],
  [
    'source',
    'Prince Ivanhoe',
    '1981-800bf82a041d',
    'Bristol Channel',
    'A passenger account of the rescue',
    'A local account records the evacuation. It offers another way to check the sequence in the casualty return.',
    'Lloyd’s return · p. 64',
    12,
    'A traceable source was added with a page reference.',
  ],
  [
    'challenge',
    'Lucona',
    '1977-58917e8f90d0',
    'Indian Ocean',
    'Was the aircraft label a catalog error?',
    'The return describes an explosion. The cause needs a separate check against the inquiry.',
    'Lloyd’s return · p. 6',
    0,
    'This interpretation remains disputed. No points are listed for the challenge.',
  ],
]
function example(index, person, offset = index) {
  const [type, name, slug, area, title, summary, label, points, explanation] = work[index]
  const key = name.toUpperCase() + ' (' + slug.slice(0, 4) + ')'
  const evidence = library.studies[key].map((url, i) =>
    ref(
      i === 2
        ? 'Legal account'
        : i
        ? ['', 'Second entry', 'Parliament', 'Incident report', 'Local account', 'Shipwreck list'][index]
        : label,
      url,
    ),
  )
  return {
    id: 'jQ' + offset + 'ke',
    type,
    area,
    title,
    summary,
    points: person ? points : null,
    explanation: person ? explanation : null,
    visibility: 'public',
    contributor: person,
    status: ['published', 'corrected', 'published', 'published', 'published', 'disputed'][index],
    anonymous: !person,
    timestamp: new Date(Date.UTC(2026, 11, 19) - offset * 86400000).toISOString(),
    evidence,
    research: ref(
      name + ' · ' + slug.slice(0, 4),
      '/discover/' + name.toLowerCase().replaceAll(' ', '-') + '-' + slug,
    ),
  }
}
const history = work.map((_, i) => example(i, researchers[0]))
const replies = [
  [
    'corroboration',
    0,
    'The page reference checks out',
    'The entry on the scanned page matches the ship named in the printed index.',
  ],
  [
    'challenge',
    1,
    'The date still needs a second reading',
    'The return and the court record disagree. Which date describes the sinking itself?',
  ],
  [
    'extension',
    2,
    'A parliamentary answer adds context',
    'The official answer helps trace the inquiry that followed the loss.',
  ],
  [
    'correction',
    3,
    'A revised account of the grounding',
    'The incident report separates the first calls for assistance from the grounding.',
  ],
].map(([action, i, title, summary]) => ({
  id: 'uPT' + i,
  action,
  unread: i < 2,
  visibility: 'public',
  original: history[i],
  response: {
    ...example(i, researchers[i + 1], i + 10),
    timestamp: new Date(Date.UTC(2026, 11, 21) - i * 86400000).toISOString(),
    type: action,
    title,
    summary,
    status: i === 1 ? 'disputed' : 'published',
    points: [4, 0, 6, 8][i],
    explanation: [
      'An independent reading supports the citation.',
      'The conflicting dates remain under review.',
      'A new public source extends the inquiry.',
      'The account now distinguishes two events.',
    ][i],
  },
}))
const activity = [
  replies[0].response,
  replies[1].response,
  history[0],
  example(3, null, 9),
  ...history.slice(1),
  ...replies.slice(2).map((r) => r.response),
].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
const areas = Array.from(new Set(history.map((r) => r.area)))
const milestones = [
  {
    type: 'source',
    label: 'Archive reader',
    description: 'Linked an original document to a ship.',
    visibility: 'public',
  },
  {
    type: 'identification',
    label: 'Ship identifier',
    description: 'Matched a vessel across records.',
    visibility: 'public',
  },
  {
    type: 'correction',
    label: 'Careful reader',
    description: 'Corrected a historical account.',
    visibility: 'public',
  },
]
function profile(who, items) {
  const active = items.length > 0
  return {
    ...who,
    joined: '2026-05-03',
    totals: {
      contributions: items.length,
      ships: new Set(items.map((r) => r.research.url)).size,
      sources: new Set(items.flatMap((r) => r.evidence.map((e) => e.url))).size,
      points: items.length === 120 ? 1300 : active ? [65, 4, 0, 6, 8, 0][researchers.indexOf(who)] : 0,
    },
    vessels: Array.from(new Map(items.map((r) => [r.research.url, r.research])).values()),
    areas: Array.from(new Set(items.map((r) => r.area))),
    milestones: active && who === researchers[0] ? milestones : [],
  }
}
export function fixture(url, scenario = 'normal') {
  const path = url.pathname.slice('/api/community/'.length),
    q = url.searchParams
  const empty = scenario === 'new'
  const data = empty
    ? []
    : scenario === 'long'
    ? Array.from({ length: 120 }, (_, i) => example(i % 6, researchers[0], i))
    : history
  const page = (items, n = 4) => {
    const pos = Number(q.get('cursor')?.split('=')[1] || 0)
    return {
      items: items.slice(pos, pos + n),
      nextCursor: pos + n < items.length ? 'demo=' + (pos + n) : null,
    }
  }
  const feed = (items, personal = false) => ({
    ...page(
      items.filter(
        (r) =>
          (!q.get('type') || q.get('type') === r.type) &&
          (!q.get('area') || q.get('area') === r.area) &&
          (!q.get('researcher') || q.get('researcher') === r.contributor?.handle),
      ),
    ),
    areas: personal ? [...new Set(items.map((item) => item.area))] : areas,
    researchers: personal || empty ? [] : researchers.slice(0, 5),
  })
  if (scenario === 'error') return 503
  if (scenario === 'signed-out' && path.startsWith('me')) return 401
  if (path === 'activity') return feed(empty ? [] : activity)
  if (path.startsWith('profile/')) {
    const who = researchers.find((r) => r.handle === path.split('/')[1])
    if (!who || scenario === 'withdrawn') return 404
    const items = who === researchers[0] ? data : activity.filter((r) => r.contributor === who)
    return path.endsWith('/contributions') ? feed(items, true) : profile(who, items)
  }
  if (path === 'leaderboard') {
    const category = q.get('category') || 'all'
    const ranks = {
      all: [
        [0, 65],
        [4, 8],
        [3, 6],
        [1, 4],
        [2, 0],
      ],
      correction: [
        [0, 1],
        [4, 1],
      ],
      source: [[0, 2]],
      identification: [[0, 1]],
      discovery: [[0, 1]],
      corroboration: [[1, 1]],
    }
    return page(
      empty
        ? []
        : ranks[category].map(([i, value], j) => ({
            visibility: 'public',
            rank: category === 'correction' ? 1 : j + 1,
            value,
            unit: category === 'all' ? 'points' : value === 1 ? 'entry' : 'entries',
            contributor: researchers[i],
            featured: activity.find(
              (r) => r.contributor === researchers[i] && (category === 'all' || r.type === category),
            ),
          })),
      4,
    )
  }
  if (path === 'me')
    return {
      profile: empty ? null : profile(researchers[0], data),
      unread: empty ? 0 : 2,
      ...page(data),
      outcomes: empty
        ? []
        : [
            { label: 'published', count: data.length, detail: 'Visible in your public research history.' },
            { label: 'awaiting your review', count: 2, detail: 'Only you can see these in your logbook.' },
            { label: 'withdrawn', count: 1, detail: 'No longer on your public profile.' },
          ],
      next: [
        ref('Resolve the date for Salem', history[1].research.url),
        ref('Browse open investigations', '/discover'),
      ],
    }
  if (path === 'me/notifications') return page(empty ? [] : replies, 3)
  return 404
}

export async function demo(port = 0, scenario = 'normal') {
  const mime = {
    '.js': 'text/javascript',
    '.html': 'text/html',
    '.css': 'text/css',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.woff2': 'font/woff2',
  }
  const server = createServer(async (req, res) => {
    try {
      const host = '127.0.0.1:' + server.address().port
      if (req.method !== 'GET' || req.headers.host !== host) throw Error()
      const url = new URL(req.url, 'http://' + host)
      const path = url.pathname === '/' ? '/index.html' : url.pathname
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
      )
      if (path.startsWith('/api/community/')) {
        const body = fixture(url, scenario)
        res.writeHead(typeof body === 'number' ? body : 200, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify(body))
      }
      if (path === '/api/investigations') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end(
          JSON.stringify({
            investigations: [
              {
                id: 'a'.repeat(32),
                prompt: 'What did the ship carry?',
                byline: 'A reader',
                contributions: 2,
              },
            ],
            next: null,
          }),
        )
      }
      if (path === '/findings.atom') {
        res.writeHead(200, { 'Content-Type': 'application/atom+xml' })
        return res.end(`<feed xmlns="http://www.w3.org/2005/Atom">
          <entry><id>https://everylostship.com/finding/${'b'.repeat(32)}</id>
            <title>SS Example</title><author><name>@Reader</name></author>
            <updated>2026-12-19T00:00:00Z</updated><summary>&lt;b&gt;Possible match&lt;/b&gt;</summary>
            <link href="https://external.example/"/></entry>
          <entry><id>https://external.example/private</id></entry></feed>`)
      }
      if (path === '/discover' || /^\/discover\/[a-z0-9-]+$/.test(path)) {
        const response = await stories(new Request(url), {}, async () => null)
        res.writeHead(response.status, Object.fromEntries(response.headers))
        return res.end(await response.text())
      }
      if (!/^\/[\w./-]+$/.test(path) || path.includes('..') || !mime[extname(path)]) throw Error()
      let body = readFileSync('public' + path)
      if (path === '/community.html')
        body = body
          .toString()
          .replace('<body>', '<body><div class="demo">Local preview · Fictional contributions</div>')
      res.writeHead(200, { 'Content-Type': mime[extname(path)] })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok))
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const preview = await demo(Number(process.env.PORT) || 4387, process.env.SCENARIO)
  console.log(preview.origin + '/community.html?profile=' + researchers[0].handle)
}
