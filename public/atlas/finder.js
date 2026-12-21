async function unpack() {
  const file = await fetch('/atlas/places.gz')
  if (!file.ok) throw Error('Map data unavailable')
  const raw = await file.arrayBuffer()
  if (new Uint8Array(raw)[0] !== 31) return new Uint8Array(raw)
  return new Uint8Array(
    await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  )
}
const norm = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[,.'’ -]+/g, ' ')
    .trim()

// Build a first-character bucket once, preserving population order.
const index = unpack().then((data) => {
  const buckets = new Map()
  for (const row of JSON.parse(new TextDecoder().decode(data))) {
    const [name, country, region] = row
    const key = norm(name)
    if (!buckets.has(key[0])) buckets.set(key[0], [])
    buckets.get(key[0]).push([key, norm(name + ' ' + country), norm(name + ' ' + region), row])
  }
  return buckets
})
let latest = 0
self.onmessage = async ({ data: { id, key } }) => {
  latest = id
  try {
    const buckets = await index
    if (latest !== id) return
    const exact = [],
      prefix = []
    for (const [name, c, a, row] of buckets.get(key[0]) || []) {
      if (name === key) exact.push(row)
      else if (prefix.length < 7 && (name.startsWith(key) || c.startsWith(key) || a.startsWith(key)))
        prefix.push(row)
      if (exact.length === 7) break
    }
    self.postMessage({ id, rows: exact.concat(prefix).slice(0, 7) })
  } catch {
    self.postMessage({ id, error: true })
  }
}
