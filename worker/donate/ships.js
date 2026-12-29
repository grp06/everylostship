import collections from '../../catalog/manifest.json' with { type: 'json' }
import redirects from '../../catalog/redirects.json' with { type: 'json' }
import { historyFor } from '../histories/store.js'
import { record } from '../library.js'
import { brief, investigations, leads, reviewed } from '../questions.js'
import { followup, resolution } from '../discovery/state.js'

const method =
  'Check an original log, register or contemporary account. Match the vessel and date against independent details such as the owner, route or tonnage. Distinguish namesakes and report uncertainty.'

// Only use published catalog entries and editorial questions. Private research,
// community submissions and client-supplied descriptions never enter the task.
export async function shipTarget(env, slug, mission) {
  if (typeof slug !== 'string' || !/^[a-z0-9-]{1,100}$/.test(slug) || Object.hasOwn(redirects, slug))
    return null
  const profile = '/wrecks/' + slug
  const study = investigations.get(slug)
  if (mission !== undefined) {
    const id = 'ship/' + slug + '/' + mission
    const answer = resolution(id)
    if (answer) return {
      task: { id, slug, name: answer.name, year: answer.year, question: answer.question,
        profile: profile + '#discoveries', context: answer.answer, source: answer.evidence[0].url,
        method: 'Read the published evidence and select a follow-up question.' },
      extended: null,
    }
    const next = followup(slug, mission)
    if (next) return next
    const history = await historyFor(env, slug)
    const task = history?.tasks.find((t) => t.id === mission)
    if (!task) return null
    const { name, date, region, kind, scan, lead } = history
    const source =
      lead?.url ||
      study?.links[0]?.[1] ||
      (scan && 'https://archive.org/download/HECCR1890/' + scan.year + '.pdf#page=' + scan.page) ||
      collections.ukho.url
    return {
      task: {
        id: 'ship/' + slug + '/' + task.id,
        slug,
        name,
        year: Number(date.slice(0, 4)),
        question: task.question,
        method: task.method,
        context: [kind, region, 'Catalog date: ' + date, task.context, lead?.text || (!task.context && study?.summary)]
          .filter(Boolean)
          .join(' · '),
        source,
        profile,
      },
      ...(task.context && study?.links && { sources: study.links }),
      extended: '/campaign/ship/' + slug + '?mission=' + task.id,
    }
  }

  const row = await record(env, slug)
  if (!row) return null
  const detail = JSON.parse(row.detail)
  const matches = await Promise.all((detail.possible || []).map((id) => record(env, id)))
  const others = matches.filter(Boolean).map((r) => ({ source: JSON.parse(r.detail).sources[0] }))
  const { question } = brief(row, detail, others)
  const original = detail.sources?.[0]
  const link = study?.links[0]?.[1] || reviewed.get(slug)?.url || detail.links?.[0]?.[1] || original?.link
  const source = link?.startsWith('https://')
    ? link
    : collections[original?.id]?.url || 'https://everylostship.com' + profile
  return {
    task: {
      id: 'ship/' + slug,
      slug,
      name: row.name,
      year: row.year || 'Undated',
      question,
      method,
      context: [
        row.kind,
        row.region,
        original?.date,
        study?.summary || leads.get(slug)?.reason || detail.summary,
      ]
        .filter(Boolean)
        .join(' · '),
      source,
      profile,
    },
    extended: '/contribute?ship=' + encodeURIComponent('w:' + slug) + '&mode=agent',
  }
}
