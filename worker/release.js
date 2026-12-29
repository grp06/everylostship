import { reviewDonations } from './donate/review.js'
// This entry point is deliberately restricted to the private rehearsal host.
import app, { digest } from './index.js'
import { readCookie } from './accounts.js'
import { inspect } from './volunteer/review.js'
import { review } from './review.js'
import { operations, metered, record } from './operations.js'
const host = 'everylostship-staging.gpickett00.workers.dev'
const client = '131268047113-to29hn2hm0snlmmtpj7amvtmrg4sptfk.apps.googleusercontent.com'
const error = (status) =>
  Response.json(
    {
      error:
        status === 429 ? 'Please slow down.' : status === 503 ? 'Research unavailable.' : 'Private preview.',
    },
    { status },
  )
const cached = new Map()
const staticData = new Set([
  '/api/atlas/world',
  '/api/atlas/coverage',
  '/api/atlas/studies',
  '/api/atlas/world-index',
])
function protect(response) {
  const r = new Response(response.body, response)
  r.headers.delete('access-control-allow-origin')
  r.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  r.headers.set('Cache-Control', 'private, no-store')
  r.headers.set('X-Content-Type-Options', 'nosniff')
  if (!r.headers.has('referrer-policy')) r.headers.set('Referrer-Policy', 'no-referrer')
  return r
}
async function matches(input, key) {
  if (!input || !key || input.length !== 64) return false
  const [a, b] = await Promise.all([digest(input), digest(key)])
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return !diff
}
async function identity(req, env) {
  const h = req.headers
  if (await matches(h.get('x-stage-access'), env.STAGE_KEY)) {
    return {
      person: 'automation',
      role: (await matches(h.get('x-ops-access'), env.OPS_KEY)) ? 'operator' : 'reader',
    }
  }
  const cookie = readCookie(req, '__Host-els-session')
  if (!cookie) return null
  return env.DB.prepare(
    `SELECT w.person,r.role FROM web_sessions w JOIN ops_roles r ON r.proof=w.proof WHERE w.proof=? AND w.expires>? AND r.policy=? AND NOT EXISTS (SELECT 1 FROM ops_suspended WHERE person=w.person)`,
  )
    .bind(await digest(cookie), Date.now(), await digest(env.ADMIN_EMAIL + '|' + (env.ACCESS_EMAILS || '')))
    .first()
}
async function route(req, env, u, s) {
  // Serve citations only. Raw index assets never leave the Worker.
  if (/^\/guide(?:\/|$)/i.test(u.pathname)) return error(404)
  const path = u.pathname,
    get = req.method === 'GET',
    post = req.method === 'POST',
    origin = req.headers.get('origin')
  if (origin && origin !== u.origin) return error(403)
  if (
    (get || req.method === 'HEAD') &&
    ['/stage.js', '/atlas/login.html', '/atlas/login.js', '/coast.txt'].includes(path)
  )
    return app.fetch(req, env)
  const auth = post && ['/api/auth/challenge', '/api/auth/google', '/api/auth/logout'].includes(path)
  const agent =
    post &&
    /^Bearer els_a_[0-9a-f]{32}$/.test(req.headers.get('authorization') || '') &&
    /^\/api\/(next|report|notes|campaign\/file|coast\/(assess|archive|contribute|file|read|record))$/.test(path)
  const user = agent || auth ? null : await identity(req, env)
  if (!user && !agent && !auth) {
    if (get && !path.startsWith('/api/') && req.headers.get('accept')?.includes('text/html')) {
      return new Response(
        `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Every Lost Ship · Private preview</title><style>body{margin:0;display:grid;place-items:center;min-height:100svh;background:#a8d8d6;color:#153949}main{width:min(80vw,340px);padding:36px 6vw;border:1px solid #607e74;background:#faf3df;text-align:center;box-shadow:0 6px 0 #21505a30}p{font:16px/1.6 system-ui}small{font:700 11px monospace;letter-spacing:2px}iframe{border:0;width:100%;height:70px}</style><main><small>PRIVATE PREVIEW</small><h1>Every Lost Ship</h1><p>Use your invited Google account to explore the staging atlas.</p><iframe title="Sign in with Google" src="/atlas/login.html"></iframe></main><script src="/stage.js"></script></html>`,
        {
          status: 401,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
          },
        },
      )
    }
    return error(401)
  }
  if (
    ['/api/ops', '/api/ops/review', '/api/ops/volunteer', '/api/ops/donations'].includes(path) &&
    post &&
    env.LIMIT &&
    !(await env.LIMIT.limit({ key: 'operations:' + user.person })).success
  )
    return error(429)
  if (env.LIMIT && (get || req.method === 'HEAD') && /^\/(api|case|finding|library|discover)(\/|$)/.test(path)) {
    if (
      !(await env.LIMIT.limit({ key: 'read:' + (req.headers.get('CF-Connecting-IP') || 'shared') })).success
    )
      return error(429)
    env.READ_LIMIT_CHECKED = true
  }
  if (path === '/api/ops/donations') return user?.role === 'operator' ? reviewDonations(req, env, user.person) : error(403)
  if (path === '/api/ops/volunteer') return user?.role === 'operator' ? inspect(req, env, user.person) : error(403)
  if (path === '/api/ops/review') return user?.role === 'operator' ? review(req, env, user.person) : error(403)
  if (path === '/api/ops' || path === '/ops' || path.startsWith('/ops.')) {
    if (user?.role !== 'operator') return error(403)
    if (path === '/api/ops') return operations(req, env, user.person)
  }
  if (post && !auth && path !== '/api/welcome/count') {
    const limits = await env.DB.prepare('SELECT * FROM ops_limits WHERE id=1').bind().first()
    if (limits.paused && !['/api/me', '/api/coast/me', '/api/logbook', '/api/stop'].includes(path)) return error(503)
    env.PARALLEL_DAILY_LIMIT = String(Math.min(limits.daily, +env.PARALLEL_DAILY_LIMIT || 0))
  }
  // Only these unfiltered immutable catalog projections may be reused. Never cache sessions or research.
  const key = get && !u.search && staticData.has(path) && env.RELEASE ? env.RELEASE + path : null
  if (key && cached.has(key)) {
    s.cached = true
    return new Response(cached.get(key), { headers: { 'content-type': 'application/json' } })
  }
  const response = await app.fetch(req, env)
  if (key && response.ok) {
    const body = await response.text()
    if (body.length < 500000) {
      if (cached.size >= 8) cached.delete(cached.keys().next().value)
      cached.set(key, body)
    }
    return new Response(body, response)
  }
  if (
    response.body &&
    /^(text\/html|application\/(atom\+)?xml)/i.test(response.headers.get('content-type') || '')
  ) {
    const headers = new Headers(response.headers)
    headers.delete('Content-Length')
    headers.delete('etag')
    headers.delete('Content-Encoding')
    return new Response(
      (await response.text()).replaceAll(/https:\/\/(?:www\.)?everylostship\.com/g, u.origin),
      { status: response.status, headers },
    )
  }
  return response
}
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url)
    if (
      u.origin !== 'https://' + host ||
      env.STAGING_HOST !== host ||
      env.GOOGLE_CLIENT_ID !== client ||
      env.AUTH_MODE !== 'google' ||
      !env.ADMIN_EMAIL ||
      !env.DB ||
      !env.CATALOG ||
      !env.ASSETS
    )
      return protect(error(503))
    const stats = { reads: 0, writes: 0, queries: 0, cached: false },
      start = Date.now()
    let r
    try {
      r = await route(
        req,
        {
          ...env,
          DB: metered(env.DB, stats),
          CATALOG: metered(env.CATALOG, stats),
          DOCUMENT_INDEX: env.DOCUMENT_INDEX && metered(env.DOCUMENT_INDEX, stats),
        },
        u,
        stats,
      )
    } catch {
      r = error(503)
    }
    const response = protect(r)
    if (
      (u.pathname.startsWith('/api/') || !u.pathname.includes('.')) &&
      !u.pathname.startsWith('/api/ops') &&
      (r.status !== 401 || u.pathname.startsWith('/api/auth') || req.method === 'POST')
    ) {
      const pending = record(env.DB, u.pathname, r.status, Date.now() - start, stats).catch(() =>
        console.error('Aggregate update failed'),
      )
      if (ctx) ctx.waitUntil(pending)
      else await pending
    }
    return response
  },
  async scheduled(event, env, ctx) {
    if (env.STAGING_HOST === host && env.ARCHIVE_KEY)
      ctx.waitUntil(env.DB.prepare('DELETE FROM archive_searches WHERE expires<=?').bind(Date.now()).run())
    if (env.STAGING_HOST === host)
      ctx.waitUntil(env.DB.prepare('DELETE FROM campaign_intake WHERE expires<=?').bind(Date.now()).run())
    if (env.STAGING_HOST === host)
      ctx.waitUntil(
        env.DB.prepare('DELETE FROM ops_metrics WHERE hour<?')
          .bind(Math.floor(Date.now() / 3600000) - 24 * 30)
          .run(),
      )
  },
}
