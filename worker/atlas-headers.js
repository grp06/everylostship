// Only the transient sign-in frame loads Google's identity script.
export function atlasHeaders(path) {
  // Only public artwork, map library and static geographic data can bypass revalidation.
  if (
    /^\/atlas\/(?:charts\/\d+|coast\.bin|places)\.gz$/.test(path) ||
    /^\/atlas\/(?:[a-z0-9]+\.(?:webp|ttf)|maplibre\.(?:js|css))$/.test(path)
  )
    return { 'Cache-Control': 'public, max-age=86400, no-transform' }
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
