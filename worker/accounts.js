import { createRemoteJWKSet, jwtVerify } from 'jose'

const google = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const login = '__Host-els-login'
const session = '__Host-els-session'
const lifetime = 7 * 86400

export function readCookie(req, name) {
  const part = (req.headers.get('cookie') || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(name + '='))
  const value = part?.slice(name.length + 1)
  return /^[0-9a-f]{64}$/.test(value || '') ? value : ''
}
function cookie(response, name, value, seconds) {
  response.headers.append(
    'set-cookie',
    `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`,
  )
  return response
}
export async function account(ctx) {
  const { req, env, path, b, check, q, one, run, t, digest, uuid, data } = ctx
  check(req.headers.get('origin') === new URL(req.url).origin, 'Same-origin request required.', 403)
  const proof = await digest(readCookie(req, session))
  if (path === '/api/auth/logout') {
    await run('DELETE FROM web_sessions WHERE proof=?', proof)
    return cookie(data({ signedIn: false }), session, '', 0)
  }
  if (!path.startsWith('/api/auth/')) {
    check(!req.headers.has('authorization'), 'Use your signed-in browser.', 401)
    const person = await one(
      `SELECT p.* FROM web_sessions w JOIN people p ON p.id=w.person
      JOIN google_accounts g ON g.person=p.id WHERE w.proof=? AND w.expires>?`,
      proof,
      t,
    )
    check(person, 'Sign in with Google.', 401)
    return person
  }
  const clientId = env.GOOGLE_CLIENT_ID
  check(
    clientId && /^[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId),
    'Google sign-in is not configured.',
    503,
  )
  if (path === '/api/auth/challenge') {
    const seed = uuid() + uuid()
    const nonce = await digest(seed)
    await env.DB.batch([
      q('DELETE FROM login_challenges WHERE expires<=?', t),
      q('DELETE FROM web_sessions WHERE expires<=?', t),
      q('INSERT INTO login_challenges VALUES(?,?)', nonce, t + 300000),
    ])
    return cookie(data({ clientId, nonce }), login, seed, 300)
  }
  check(path === '/api/auth/google', 'Unknown sign-in operation.', 404)
  const seed = readCookie(req, login)
  const nonce = await digest(seed)
  check(
    seed &&
      typeof b.credential === 'string' &&
      (await one('SELECT 1 FROM login_challenges WHERE proof=? AND expires>?', nonce, t)),
    'Restart sign-in.',
    401,
  )
  let claims
  try {
    const result = await jwtVerify(b.credential, google, {
      issuer: ['accounts.google.com', 'https://accounts.google.com'],
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
      maxTokenAge: 300,
      clockTolerance: 5,
    })
    claims = result.payload
  } catch (err) {
    if (err.code === 'ERR_JWKS_TIMEOUT' || err instanceof TypeError)
      return data({ error: 'Google verification unavailable.' }, 503)
    return data({ error: 'Invalid Google credential.' }, 401)
  }
  check(
    claims.nonce === nonce &&
      typeof claims.sub === 'string' &&
      claims.sub.length > 0 &&
      claims.sub.length <= 255 &&
      claims.aud === clientId &&
      (claims.azp === undefined || claims.azp === clientId),
    'Invalid Google credential.',
    401,
  )
  const subject = await digest('google:' + claims.sub)
  let role
  if (env.STAGING_HOST || env.ADMIN_EMAIL) {
    const email = typeof claims.email === 'string' && claims.email.toLowerCase()
    const operator = claims.email_verified === true && email && email === env.ADMIN_EMAIL?.toLowerCase()
    role = operator ? 'operator' : env.STAGING_HOST ? 'reader' : undefined
    const allowed = (env.ACCESS_EMAILS || '')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
    check(
      !env.STAGING_HOST || (claims.email_verified === true && email && (operator || allowed.includes(email))),
      'Private preview.',
      403,
    )
    check(
      !(await one(
        'SELECT 1 FROM ops_suspended s JOIN google_accounts g ON g.person=s.person WHERE g.subject=?',
        subject,
      )),
      'Access suspended.',
      403,
    )
  }
  const id = uuid(),
    token = uuid() + uuid(),
    expires = t + lifetime * 1000
  // A conditional delete wins once even when two valid callbacks race.
  const consumed = await run('DELETE FROM login_challenges WHERE proof=? AND expires>?', nonce, Date.now())
  check(consumed.meta.changes === 1, 'Restart sign-in.', 401)
  await env.DB.batch([
    q(
      `INSERT INTO people(id,secret,alias,created)
       SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM google_accounts WHERE subject=?)`,
      id,
      await digest(uuid() + uuid()),
      'Petrel ' + id.slice(-8).toUpperCase(),
      t,
      subject,
    ),
    q('INSERT INTO google_accounts(subject,person) SELECT ?,id FROM people WHERE id=?', subject, id),
    q('DELETE FROM web_sessions WHERE proof=?', proof),
    q(
      'INSERT INTO web_sessions SELECT ?,person,? FROM google_accounts WHERE subject=?',
      await digest(token),
      expires,
      subject,
    ),
    ...(role
      ? [
          q(
            'INSERT INTO ops_roles VALUES(?,?,?)',
            await digest(token),
            role,
            await digest(env.ADMIN_EMAIL + '|' + (env.ACCESS_EMAILS || '')),
          ),
        ]
      : []),
  ])
  return cookie(cookie(data({ signedIn: true, expires }), login, '', 0), session, token, lifetime)
}
