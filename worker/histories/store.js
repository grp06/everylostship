import { missions } from './tasks.js'
// Public, position-free records only. Assets are split by the existing
// catalog suffix so a ship view needs at most one small static read.
export async function historyFor(env, slug) {
  if (!/^[a-z0-9-]+-[a-f0-9]{12}$/.test(slug)) return
  const file = '/histories/data/' + slug.slice(-2) + '.json'
  try {
    const shard = env.localHistory
      ? await env.localHistory(file)
      : await (await env.ASSETS.fetch('https://everylostship.com' + file)).json()
    if (Object.hasOwn(shard,slug)) return { ...shard[slug], tasks: missions(shard[slug], slug) }
  } catch {
    // An unavailable supplement must not take down the underlying catalog.
  }
}
