import { records } from './discovery/records.js'
import { featured } from './discovery/state.js'

const escape = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const labels = { open: 'Open question', evidence: 'Evidence found', review: 'Under review' }

function questionCard({ slug, mission, state, region, year, question, detail }) {
  const place = [region, year].filter(Boolean).join(' · ')
  const stage = [labels[state], place].filter(Boolean).join('\u00a0 / \u00a0')
  const anchor = records.some((r) => r.slug === slug) ? '#discoveries' : '#study'
  const open = state === 'open'
  const href = open ? '/donate?target=ship/' + slug + '/' + mission : '/donate'
  return `<div>
          <small id="stage">${escape(stage)}</small>
          <h2 id="mystery">${escape(question)}</h2>
          <p id="clues">${escape(detail)}</p>
          <a class="source" href="/wrecks/${escape(slug)}${anchor}">Compare the records →</a>
        </div>
        <div class="assist">
          <a href="${escape(href)}">${open ? 'Help check this with AI' : 'Try another question'} →</a>`
}

function discoveryCard({ slug, name, question, answer }) {
  return `<a id="latest" href="/wrecks/${escape(slug)}#discoveries">
            <small>${escape(name)} · Resolved</small>
            <h3>${escape(question)}</h3>
            <p>${escape(answer)}</p>
          </a>`
}

async function readFeature(req, env) {
  if (env.LIMIT && !env.READ_LIMIT_CHECKED) {
    const key = 'read:' + (req.headers.get('CF-Connecting-IP') || 'shared')
    if (!(await env.LIMIT.limit({ key })).success) return null
  }
  return featured(env)
}

// Never expose a stale question as open, even before scripts run. A slow or
// unavailable queue leaves the generic guest link and the checked discovery.
export async function homepage(req, env, asset, headers) {
  for (const name of ['etag', 'last-modified', 'content-length', 'content-encoding']) headers.delete(name)
  headers.set('Cache-Control', 'no-cache, no-transform')
  if (req.method === 'HEAD') return new Response(null, { headers })

  let timer
  const deadline = new Promise((resolve) => {
    timer = setTimeout(resolve, 600)
  })
  const [template, feature] = await Promise.all([
    asset.text(),
    Promise.race([readFeature(req, env).catch(() => null), deadline]).finally(() => clearTimeout(timer)),
  ])
  let html = template
  if (feature?.current)
    html = html.replace(/<!-- guest-question -->[^]*?<!-- \/guest-question -->/, () => questionCard(feature.current))
  const latest = records.at(-1)
  if (latest)
    html = html.replace(/<!-- latest-discovery -->[^]*?<!-- \/latest-discovery -->/, () => discoveryCard(latest))
  return new Response(html, { headers })
}
