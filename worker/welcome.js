const actions = new Set([
  'landing',
  'investigation_open',
  'area_view',
  'research_start',
  'prompt_created',
  'prompt_copied',
  'logbook_open',
  'return_day',
])
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const empty = (status) => new Response(null, { status, headers })
export async function welcome(req, env, u) {
  if (u.pathname === '/api/welcome/recent') {
    if (req.method !== 'GET') return empty(405)
    const { results } = await env.DB.prepare(
      `SELECT id,byline,prompt,contributions FROM (
        SELECT s.id,s.byline,s.prompt,s.contributions,r.started,
          row_number() OVER (PARTITION BY s.prompt ORDER BY r.started DESC,s.id) AS position
        FROM shared_investigations s JOIN investigation_handles h ON h.handle=s.id
        JOIN runs r ON r.id=h.run
      ) WHERE position=1 ORDER BY started DESC,id LIMIT 3`,
    )
      .bind()
      .all()
    return Response.json({ investigations: results }, { headers })
  }
  if (u.pathname !== '/api/welcome/count') return empty(404)
  if (req.method !== 'POST') return empty(405)
  const h = req.headers
  if (h.get('origin') !== u.origin || (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin'))
    return empty(403)
  if (h.get('sec-gpc') === '1' || h.get('dnt') === '1') return empty(204)
  if (u.search || !/^text\/plain(;\s*charset=utf-8)?$/i.test(h.get('content-type') || '')) return empty(400)
  const size = Number(h.get('content-length'))
  if (!Number.isInteger(size) || size < 1 || size > 32 || h.has('content-encoding')) return empty(400)
  const action = await req.text()
  if (!actions.has(action)) return empty(400)
  if (
    env.LIMIT &&
    !(await env.LIMIT.limit({ key: 'welcome:' + (h.get('CF-Connecting-IP') || 'shared') })).success
  )
    return empty(429)
  await env.DB.prepare(
    `INSERT INTO welcome_totals(day,event) VALUES(date('now'),?)
 ON CONFLICT(day,event) DO UPDATE SET total=total+1`,
  )
    .bind(action)
    .run()
  return empty(204)
}
