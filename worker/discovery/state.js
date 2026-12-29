import { records } from './records.js'

const thistlemor = 'thistlemor-1909-9d812442a747'

// Use the same question on the homepage, the ship record and the assignment.
function featureFollowup(slug, mission, region, detail) {
  const { name, year, followups } = records.find(r => r.slug === slug)
  const { question } = followups.find(f => f.id === mission)
  return { slug, name, year, region, mission, question, detail }
}

// Queue order is editorial. A submitted lead can pause a question, never
// supply public text or settle a question. Only checked records do that.
const queue = [
  {
    slug: 'malmi-1979-10ff53a41266', name: 'Malmi', year: 1979, region: 'Baltic Sea',
    mission: 'voyage', question: 'Where was Malmi bound?',
    detail: 'Lloyd’s lists Gdańsk to Koverhar with coke. Sweden’s marine agency lists Gdynia to Turku with coal. Can a port record settle it?',
  },
  featureFollowup(thistlemor, 'log', 'Bristol Channel',
    'The inquiry names nine survivors from Thistlemor. The UK Hydrographic Office lists eight. Can the captain’s account explain why?'),
  featureFollowup('heathfield-1910-e840d1e83880', 'length', 'North Sea',
    'The launch notice says 290 feet. The inquiry gives 283.3 feet. Can a survey explain how each length was measured?'),
  featureFollowup(thistlemor, 'busher', 'Bristol Channel',
    'A jury praised Busher for swimming with a line during the Thistlemor rescue. Did a lifesaving society honour him too?'),
  featureFollowup(thistlemor, 'minto', 'Bristol Channel',
    'Andrew Minto survived the sinking of Thistlemor. Can a later crew list tell us what happened to him?'),
]
export const featuredMission = (slug, mission) => queue.find(q => q.slug === slug && q.mission === mission)
const target = ({ slug, mission }) => 'ship/' + slug + '/' + mission
const published = new Map(records.map(r => [target(r), { ...r, state: 'resolved' }]))
// The original deck asked the very same rescue question under the bare ship ID.
export const resolution = id => published.get(id === thistlemor ? 'ship/' + id + '/lead' : id)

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
