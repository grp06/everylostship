import { DatabaseSync } from 'node:sqlite'
import { hash, returnSets } from './return-sets.mjs'

const db = new DatabaseSync('index.sqlite', { readOnly: true })
export const sets = returnSets(db)
db.close()
if (process.argv[1]?.endsWith('returns-sample.mjs')) {
  for (const [kind, list] of Object.entries(sets))
    console.log(
      kind,
      list.length,
      new Set(list.map((x) => x.page)).size,
      hash(JSON.stringify(list.map((r) => r.key))),
    )
}
