// Select by the frozen calendar, never by an occurrence in a search response.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import data from './pacific.json' with { type: 'json' }
import { openIndex } from '../documents/local.js'
import { loadBrief } from '../../worker/campaign-brief.js'
import { createHash } from 'node:crypto'

export const assignment = async () => {
  const lib = openIndex('index.sqlite')
  const first = async (k) =>
    await loadBrief(
      {
        env: { DOCUMENT_INDEX: lib.binding },
        check: (ok) => {
          if (!ok) throw Error('bad')
        },
      },
      k,
    )
  const sha = (v) => createHash('sha256').update(v).digest('hex')
  const selected = []
  for (const [i, k] of data.future.entries()) {
    const b = await first(k)
    if (b.yearbookHint) selected.push({ i, k, b })
  }
  lib.db.close()

  const records = selected
    .slice(0, 32)
    .map(({ i, k, b }, slot) => ({
      index: i,
      key: k,
      hash: sha('annual/1/' + k),
      b,
      order: slot % 2 ? ['P', 'D'] : ['D', 'P'],
    }))
  assert.equal(
    sha(readFileSync(new URL('./pacific.json', import.meta.url))),
    'b4438cd540e74c5c99b3921c92372167766ab257a9ea507de7567879cbe1898b',
  )
  assert.equal(
    sha(records.map((t) => t.key).join('\n')),
    '7c38ce9990d7dfccf2374e94f2b7c7333e9a43813c290819bb93b32febfb2bd8',
  )
  assert.equal(records.length, 32)
  assert.equal(new Set(records.map((rec) => rec.b.vessel.toLowerCase())).size, 32)
  return records
}
if (import.meta.main) {
  const rows = await assignment()
  console.log(
    'preassigned',
    rows.length,
    'distinct years',
    new Set(rows.map((t) => t.b.year)).size,
    'inventory',
    rows.filter((t) => t.b.inventoryHint).length,
  )
}
