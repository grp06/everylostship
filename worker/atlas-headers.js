// Only the transient sign-in frame loads Google's identity script.
export function atlasHeaders(path) {
  const login = path === '/atlas/login.html' || path === '/atlas/login'
  if (!login && path !== '/atlas.html' && path !== '/atlas') return {}
  const base = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; "
  return {
    'Cache-Control': 'no-store',
    'Referrer-Policy': login ? 'strict-origin' : 'no-referrer',
    'Content-Security-Policy':
      base +
      (login
        ? "frame-ancestors 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; img-src 'self' data: https://*.googleusercontent.com"
        : "frame-ancestors 'none'; frame-src 'self'; worker-src 'self' blob:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'"),
  }
}
