import { reviewDonations } from './donate/review.js'
import app, { digest } from './index.js'
import { readCookie } from './accounts.js'
import { operations, metered, record } from './operations.js'
import { inspect } from './volunteer/review.js'
import { review } from './review.js'

const unavailable = (status) =>
  new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } })
const operatorPaths = new Set(['/ops', '/ops.html', '/ops.js', '/ops.css', '/api/ops', '/api/ops/review', '/api/ops/volunteer', '/api/ops/donations'])

async function operator(req, env, url) {
  const token = readCookie(req, '__Host-els-session')
  if (!token || !env.ADMIN_EMAIL || (req.headers.has('origin') && req.headers.get('origin') !== url.origin))
    return unavailable(403)
  const session = await env.DB.prepare(
    `SELECT w.person FROM web_sessions w JOIN ops_roles r ON w.proof=r.proof
      WHERE w.proof=? AND w.expires>? AND r.role='operator' AND r.policy=?
      AND NOT EXISTS (SELECT 1 FROM ops_suspended WHERE person=w.person)`,
  )
    .bind(await digest(token), Date.now(), await digest(env.ADMIN_EMAIL + '|'))
    .first()
  if (!session) return unavailable(403)
  if (!(await env.LIMIT.limit({ key: 'operations:' + session.person })).success) return unavailable(429)
  const path = url.pathname
  if (path === '/api/ops/donations') return reviewDonations(req, env, session.person)
  const response =
    path === '/api/ops/review' || path === '/api/ops/volunteer'
      ? await (path === '/api/ops/review' ? review : inspect)(req, env, session.person)
      : path === '/api/ops'
        ? await operations(req, env, session.person)
        : await app.fetch(req, env)
  const result = new Response(response.body, response)
  result.headers.set('Cache-Control', 'private, no-store')
  result.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return result
}

async function route(req, env, url) {
  if (operatorPaths.has(url.pathname)) return operator(req, env, url)
  if (
    req.method === 'POST' &&
    url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/api/auth/') &&
    !['/api/welcome/count', '/api/me', '/api/coast/me', '/api/logbook', '/api/stop'].includes(url.pathname)
  ) {
    const limits = await env.DB.prepare('SELECT paused,daily FROM ops_limits WHERE id=1').bind().first()
    if (limits.paused) return unavailable(503)
    env.PARALLEL_DAILY_LIMIT = String(Math.min(limits.daily, Number(env.PARALLEL_DAILY_LIMIT) || 0))
  }
  // Only the archive reader may fetch encrypted shards. Check the final static URL
  // after app routing, including extensionless HTML rewrites.
  const assets = env.ASSETS
  env.GUIDE = assets
  env.ASSETS = {
    fetch(href, init) {
      const path = new URL(href).pathname
      if (!/^\/[a-z0-9_.\/-]+$/i.test(path) || path.includes('//') || /^\/(guide|ops)(?:[./]|$)/i.test(path))
        return unavailable(404)
      return assets.fetch(href, init)
    },
  }
  return app.fetch(req, env)
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (
      !['https://everylostship.com', 'https://www.everylostship.com'].includes(url.origin) ||
      env.STAGING_HOST ||
      env.ACCESS_EMAILS ||
      env.AUTH_MODE !== 'google' ||
      !env.GOOGLE_CLIENT_ID ||
      !env.ASSETS ||
      !env.DB ||
      !env.CATALOG ||
      !env.DOCUMENT_INDEX ||
      !env.LIMIT
    )
      return unavailable(503)
    const stats = { reads: 0, writes: 0, queries: 0, cached: false }
    const start = Date.now()
    let response
    try {
      response = await route(
        req,
        {
          ...env,
          DB: metered(env.DB, stats),
          CATALOG: metered(env.CATALOG, stats),
          DOCUMENT_INDEX: metered(env.DOCUMENT_INDEX, stats),
        },
        url,
      )
    } catch {
      response = unavailable(503)
    }
    if (
      ctx &&
      !operatorPaths.has(url.pathname) &&
      /^\/(api|discover|wrecks|case|finding|library)(\/|$)/.test(url.pathname)
    )
      ctx.waitUntil(
        record(env.DB, url.pathname, response.status, Date.now() - start, stats).catch(() =>
          console.error('Aggregate update failed'),
        ),
      )
    // Prevent edge HTML rewrites from adding third-party scripts, including in
    // the sign-in frame. Preserve private/no-store and the existing CSP.
    const cache = response.headers.get('cache-control') || ''
    if (/^text\/html\b/i.test(response.headers.get('content-type') || '') && !/\bno-transform\b/i.test(cache)) {
      response = new Response(response.body, response)
      response.headers.append('Cache-Control', 'no-transform')
    }
    return response
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      env.DB.batch([
        env.DB.prepare('DELETE FROM donation_runs WHERE submitted IS NULL AND started<?').bind(Date.now()-30*86400000),
        env.DB.prepare('DELETE FROM archive_searches WHERE expires<=?').bind(Date.now()),
        env.DB.prepare('DELETE FROM campaign_intake WHERE expires<=?').bind(Date.now()),
        env.DB.prepare('DELETE FROM ops_metrics WHERE hour<?').bind(Math.floor(Date.now() / 3600000) - 720),
      ]),
    )
  },
}
