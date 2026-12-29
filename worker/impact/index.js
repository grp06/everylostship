import { dashboard } from './page.js'
import { view } from './ledger.js'
import { withdraw } from './filing.js'

export async function impact(req, env, url, helpers) {
  const { check, data, read } = helpers
  if (url.pathname === '/api/impact/withdraw') {
    check(req.method === 'POST' && !url.search, 'Use POST without query parameters.', 405)
    check(
      !req.headers.has('authorization') &&
        (!req.headers.has('origin') || req.headers.get('origin') === url.origin),
      'Invalid withdrawal request.',
      403,
    )
    if (env.LIMIT)
      check(
        (
          await env.LIMIT.limit({
            key: 'impact-withdraw:' + (req.headers.get('CF-Connecting-IP') || 'shared'),
          })
        ).success,
        'Try again in a minute.',
        429,
      )
    return withdraw(await read(req), helpers)
  }
  check(['GET', 'HEAD'].includes(req.method), 'Use GET.', 405)
  const model = await view(env.DB, url.searchParams, check)
  const res =
    url.pathname === '/api/impact'
      ? data(model)
      : new Response(dashboard(model, env.impactPreview), {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, no-store',
          },
        })
  return req.method === 'HEAD' ? new Response(null, { headers: res.headers }) : res
}
