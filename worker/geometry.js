// All coordinates here refer to user search circles, town centers or coarse
// public cells. Repeating a query can never resolve a site inside a cell.
export const centers = new Map([
  ['cocoa-beach', [28.32, -80.609]],
  ['port-canaveral', [28.41, -80.605]],
  ['cocoa', [28.386, -80.743]],
  ['avon-by-the-sea', [28.368, -80.605]],
])
const radians = Math.PI / 180
const earth = 6371.0088
const wrap = (d) => Math.abs(((d + 540) % 360) - 180)
export function distance(a, b, dx) {
  const h = Math.sin((a - b) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(dx / 2) ** 2
  return 2 * earth * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
}
export function overlaps({ lat, lon, radiusKm }, y, x) {
  const a = lat * radians
  const dx = Math.max(0, wrap(lon - (x + 0.5) / 4) - 0.125) * radians
  // Closest point on the nearest meridian, clamped to this cell's parallels.
  const b = Math.atan2(Math.sin(a), Math.cos(a) * Math.cos(dx))
  return distance(a, Math.min(((y + 1) * radians) / 4, Math.max((y * radians) / 4, b)), dx) <= radiusKm + 1e-8
}
export function includes(scope, position) {
  return (
    position &&
    distance(scope.lat * radians, position[0] * radians, wrap(scope.lon - position[1]) * radians) <=
      scope.radiusKm
  )
}
export function circle(input, check) {
  check(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.keys(input).every((k) => ['lat', 'lon', 'radiusKm'].includes(k)),
    'Use lat, lon and radiusKm.',
  )
  const { lat, lon, radiusKm } = input
  check(
    Number.isFinite(lat) &&
      Math.abs(lat) <= 90 &&
      Number.isFinite(lon) &&
      Math.abs(lon) <= 180 &&
      Number.isInteger(radiusKm) &&
      radiusKm >= 1 &&
      radiusKm <= 250,
    'Choose a valid center and a whole radius of 1 to 250 km.',
  )
  return { lat, lon, radiusKm }
}
