import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const load = (file) => JSON.parse(readFileSync(file, 'utf8'))
const atlas = load('public/data/atlas/index.json')

export async function withAtlas(measure) {
  const { database } = await import('../../tests/local.js')
  const { default: worker } = await import('../../worker/index.js')
  const { client } = await import('../../tests/coast-flow.js')
  // A fresh notebook includes the seeded town questions, no private research
  // and no live contributions. Neither sign-in nor network access is needed.
  const DB = database()
  const CATALOG = database()
  const env = { DB, CATALOG, PACKED: true, WORLD_INDEX: true, AUTH_MODE: 'legacy-test' }
  const call = client((url, init) => worker.fetch(new Request(url, init), env))
  try {
    for (const [name, file] of Object.entries({
      pages: process.env.CATALOG_FILE || 'edition.sqlite',
      spatial: process.env.ATLAS_FILE || 'Atlas.sqlite',
      world: process.env.WORLD_FILE || 'World.sqlite',
    })) {
      const url = pathToFileURL(file)
      url.search = 'mode=ro'
      CATALOG.db.prepare('ATTACH DATABASE ? AS ' + name).run(url.href)
    }
    CATALOG.db.exec('PRAGMA query_only=ON')
    assert.deepEqual(await call('/api/atlas/coverage'), atlas)
    assert.deepEqual(await call('/api/atlas/world-index'), load('public/data/world/index.json'))
    return await measure(call)
  } finally {
    CATALOG.db.close()
    DB.db.close()
  }
}
