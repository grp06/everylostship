import { records } from './records.js'

// Queue order is editorial. A submitted lead can pause a question, never
// supply public text or settle a question. Only checked records do that.
const queue = [
  {
    slug: 'malmi-1979-10ff53a41266', name: 'Malmi', year: 1979, region: 'Baltic Sea',
    mission: 'voyage', question: 'Where was Malmi bound?',
    detail: 'Lloyd’s says Gdańsk to Koverhar. Sweden’s marine agency says Gdynia to Turku. Can a port record settle it?',
  },
  {
    slug: 'thistlemor-1909-9d812442a747', name: 'Thistlemor', year: 1909, region: 'Bristol Channel',
    mission: 'lead', question: 'How many people did Arndale rescue?',
    detail: 'The inquiry records nine survivors from Thistlemor. Another record lists eight. Can a ship’s log explain the difference?',
  },
  {
    slug: 'heathfield-1910-e840d1e83880', name: 'Heathfield', year: 1910, region: 'North Sea',
    mission: 'length', question: 'How long was Heathfield?',
    detail: 'The launch notice says 290 feet. The inquiry gives 283.3 feet. Can a survey explain how each length was measured?',
  },
]
const target = ({ slug, mission }) => 'ship/' + slug + '/' + mission
const published = new Map(records.map(r => [target(r), { ...r, state: 'resolved' }]))
export const resolution = id => published.get(id)

export function followup(slug, mission) {
  for (const record of records) {
    if (record.slug !== slug) continue
    const next = record.followups.find(item => item.id === mission)
    if (!next) continue
    return {
      task: {
        id: 'ship/' + slug + '/' + mission, slug, name: record.name, year: record.year,
        question: next.question, method: next.method, source: next.source,
        context: record.answer, profile: '/wrecks/' + slug + '#discoveries',
      },
      extended: null,
    }
  }
}

async function statuses(env) {
  const ids = queue.map(target)
  const { results } = await env.DB.prepare(
    `SELECT json_extract(task,'$.id') AS question, max(reviewed IS 'retain') AS retained
     FROM donation_runs
     WHERE submitted IS NOT NULL AND outcome='lead' AND reviewed IS NOT 'dismiss'
       AND CASE WHEN json_valid(task) THEN json_extract(task,'$.id') END IN (SELECT value FROM json_each(?))
     GROUP BY question`,
  ).bind(JSON.stringify(ids)).all()
  return new Map(results.map(r => [r.question, r.retained ? 'review' : 'evidence']))
}

export async function shipDiscovery(env, slug, mission) {
  const match = r => r.slug === slug && (!mission || mission === r.mission)
  const answer = records.find(match)
  if (answer) return resolution(target(answer))
  const q = queue.find(match)
  if (q) return { ...q, state: (await statuses(env)).get(target(q)) || 'open' }
  return null
}

export async function featured(env) {
  const states = await statuses(env)
  const available = queue.filter(q => !resolution(target(q)))
  const next = available.find(q => !states.has(target(q))) || available[0]
  const current = next ? { ...next, state: states.get(target(next)) || 'open' } : null
  const latest = records.at(-1)
  return { current, latest: latest ? resolution(target(latest)) : null }
}
