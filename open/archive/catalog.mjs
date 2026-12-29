import { createGunzip } from 'node:zlib'
import { check } from './files.mjs'

export const ids = ['fr', 'ie', 'ns', 'sa', 'ukho', 'wa', 'wiki']
export const columns = [
  'slug', 'name', 'year', 'date', 'region', 'type', 'flag', 'cause', 'status',
  'source', 'source_url', 'list_url', 'attribution', 'license', 'license_url',
]

// catalog/export.py guarantees single-line fields. Handle quoted commas and
// doubled quotes, and reject malformed records instead of shifting columns.
const field = /("(?:[^"]|"")*"|[^",]*)(,|$)/y
function parse(line) {
  const row = []
  field.lastIndex = 0
  for (;;) {
    const match = field.exec(line)
    check(match && row.length < columns.length, 'Invalid catalog CSV')
    const value = match[1]
    row.push(value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value)
    if (!match[2]) break
  }
  check(row.length === columns.length && /^[a-z0-9][a-z0-9-]{0,119}$/.test(row[0]), 'Invalid catalog row')
  return row
}

export async function scan(bytes, item, visit) {
  const stream = createGunzip()
  stream.end(bytes)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = '', count = -1
  for await (const chunk of stream) {
    const lines = (pending + decoder.decode(chunk, { stream: true })).split('\n')
    pending = lines.pop()
    check(pending.length < 65536, 'Oversized catalog row')
    for (const raw of lines) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
      if (++count === 0) {
        check(line === columns.join(','), 'Invalid catalog header')
        continue
      }
      check(count <= item.rows, 'Unexpected catalog row count')
      const row = parse(line)
      check(row[9] === item.name && row[10] === item.source &&
        row[12] === 'Adapted by Every Lost Ship. ' + item.attribution &&
        row[13] === item.license && row[14] === item.licenseUrl, 'Catalog credit or license mismatch')
      visit(item.id, count, row)
    }
  }
  check(!pending && !decoder.decode() && count === item.rows, 'Unexpected catalog row count or truncated CSV')
  return count
}
