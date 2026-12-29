// The release builder and the worker use the same padded Mercator grid.
// A chart only uses a region if its entire bitmap and stroke margin fit.
export const S = 8388608
export const grid = 32
export const margin = 0.25

export function regionFor({ center, w, h, z }) {
  const scale = grid / (512 * 2 ** z)
  const x = (center.x - Math.floor(center.x)) * grid
  const y = center.y * grid
  const col = Math.floor(x)
  const row = Math.min(grid - 1, Math.max(0, Math.floor(y)))
  if (
    Math.abs(x - col - 0.5) + (w / 2 + 80) * scale > 0.5 + margin ||
    Math.abs(y - row - 0.5) + (h / 2 + 80) * scale > 0.5 + margin
  ) return null
  return row * grid + col
}

export function indexCoast(bytes) {
  const xs = new Int32Array(Math.floor(bytes.length / 2)),
    ys = new Int32Array(xs.length),
    groups = [],
    rings = []
  let n = 0,
    i = 0
  function get() {
    let v = 0,
      k = 0,
      c
    do {
      c = bytes[i++]
      v |= (c & 127) << k
      k += 7
    } while (c > 127)
    return (v >>> 1) ^ -(v & 1)
  }
  while (i < bytes.length) {
    let count = get(),
      end = n + count,
      x = 0,
      y = 0,
      L = Infinity,
      T = Infinity,
      R = -Infinity,
      B = -Infinity,
      first = groups.length
    while (n < end) {
      let stop = Math.min(end, n + 64),
        l = Infinity,
        t = Infinity,
        r = -Infinity,
        b = -Infinity
      for (; n < stop; n++) {
        x += get()
        y += get()
        xs[n] = x
        ys[n] = y
        l = Math.min(l, x)
        r = Math.max(r, x)
        b = Math.max(b, y)
        t = Math.min(t, y)
      }
      groups.push(l, t, r, b, n)
      L = Math.min(L, l)
      R = Math.max(R, r)
      T = Math.min(T, t)
      B = Math.max(B, b)
    }
    rings.push(L, T, R, B, first, groups.length)
  }
  return { xs, ys, groups: new Int32Array(groups), rings: new Int32Array(rings) }
}
