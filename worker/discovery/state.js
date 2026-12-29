import { records } from './records.js'

// Queue order is editorial. A submitted lead can pause a question, never
// supply public text or settle a question. Only checked records do that.
const queue = [
  {
    slug: 'malmi-1979-10ff53a41266', name: 'Malmi', year: 1979, region: 'Baltic Sea',
    mission: 'voyage', question: 'Where was Malmi bound?',
    detail: 'Lloyd’s lists Gdańsk to Koverhar with coke. Sweden’s marine agency lists Gdynia to Turku with coal. Can a port record settle it?',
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
export const featuredMission = (slug, mission) => queue.find(q => q.slug === slug && q.mission === mission)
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
        context: [record.answer, featuredMission(slug, mission)?.detail].filter(Boolean).join(' '),
        profile: '/wrecks/' + slug + '#discoveries',
      },
      extended: null,
    }
  }
}

// Targeted snapshots start with the stable question ID. This prefix lets
// SQLite use donation_task even as the wording in the rest of a task changes.
// Only IDs and an aggregate review flag leave the database.
export async function shipStates(env, slug) {
  const prefixes = slug ? ['ship/' + slug + '/'] : queue.map(target)
  const { results } = await env.DB.prepare(
    `SELECT json_extract(task,'$.id') AS question, max(reviewed IS 'retain') AS retained
     FROM donation_runs
     WHERE submitted IS NOT NULL AND outcome='lead' AND reviewed IS NOT 'dismiss'
       AND (${prefixes.map(() => 'task GLOB ?').join(' OR ')}) AND json_valid(task)
     GROUP BY question`,
  ).bind(...prefixes.map(id => '{"id":"' + id + '*')).all()
  return new Map(results.map(r => [r.question, r.retained ? 'review' : 'evidence']))
}

function resolvedWithFollowups(answer, states) {
  const followups = answer.followups.map(item => {
    const state = states.get(target({ slug: answer.slug, mission: item.id }))
    return state ? { ...item, state } : item
  })
  return {
    ...answer,
    followups: [...followups.filter(item => !item.state), ...followups.filter(item => item.state)],
  }
}

export async function shipDiscovery(env, slug, mission, states) {
  const match = r => r.slug === slug && (!mission || mission === r.mission)
  const answer = records.find(match)
  const q = queue.find(match)
  if (!answer && !q && !mission) return null
  states ??= await shipStates(env, slug)
  if (answer) return resolvedWithFollowups(resolution(target(answer)), states)
  const item = q || { slug, mission }
  const state = states.get(target(item))
  return q || state ? { ...item, state: state || 'open' } : null
}

export async function featured(env) {
  const states = await shipStates(env)
  const available = queue.filter(q => !resolution(target(q)))
  const next = available.find(q => !states.has(target(q))) || available[0]
  const current = next ? { ...next, state: states.get(target(next)) || 'open' } : null
  const latest = records.at(-1)
  return { current, latest: latest ? resolution(target(latest)) : null }
}
