import { normalize } from '../evidence.js'
import { ships } from '../impact/questions.js'
import { record } from '../library.js'

// These dated diary entries describe a completed sinking. The register's
// printed day and the UKHO day are NOT evidence of the day in the diary.
// Pin each reviewed entry separately. Other testimony may date only a hit.
const diaries = new Map([
  ['robert-morris-1917-866e7e0a5cbf', ['SMU-90/KTBSM90-2', '1917-11-20', 'demolition charge']],
  ['rowanmore-1916-eb0b4232d44f', ['SMU-57/KTBSM57-2', '1916-10-26', 'engine room']],
  ['saint-mirren-1917-c21655170585', ['SMU-87/KTBSM87-1', '1917-05-26', '39 shells']],
])
const clauses = {
  torpedo: /\btorpedo(?:ed|es)?\b/,
  mine: /\bmine[ds]?\b/,
  gunfire: /\b(?:gunfire|shellfire|shelling|shelled)\b/,
  bomb: /\bbomb(?:ed|s)?\b/,
}
// On the three paired ships the revised chronology also prints the
// original HMSO date, identity and method. Require the SAME fingerprint.
// Its extra narrative and its reconstructions never supply a vote.
function chronology(ship) {
  if (diaries.has(ship.slug))
    return 'https://www.naval-history.net/WW1NavyBritishShips-Locations10AttackedMNDate' + ship.year + '.htm'
}

export const listHost = 'www.naval-history.net'
export const paired = [...diaries.keys()].map(slug => ships.get(slug))
export const diaryHost = 'www.uboatarchive.net'

// Only an exact same-edition link. Neither archive grants general fetch
// authority. A different transcription is never a second publisher.
export function registerSource(slug, url) {
  const ship = ships.get(slug)
  if (!ship || typeof url !== 'string') return
  if (url === ship.sources.list.url || url.replace('https://naval-history.net/', 'https://www.naval-history.net/') === chronology(ship)) return listHost
  const diary = diaries.get(slug)
  if (diary && url === ship.sources.check?.url && url === 'https://' + diaryHost + '/' + diary[0] + '.htm')
    return diaryHost
}

export function registerHint(slug, excluded) {
  const ship = ships.get(slug)
  if (!ship) return
  const check = ship.sources.check
  if (check && registerSource(slug, check.url) && !excluded.includes(diaryHost))
    return { source: check.url, method: 'Read the dated patrol diary and confirm when this ship went down. ' +
      check.ask + ' Give the ship name, sinking day as YYYY-MM-DD and the answer in your summary. ' +
      'Check the complete entry. A hit does not establish a sinking. File unresolved if unclear.' }
  if (!excluded.includes(listHost))
    return { source: chronology(ship) || ship.sources.list.url, method: 'Read the British loss list. Search the page for the full entry below the index. ' +
      'If you see only the introduction, search this site by ship name and open the full entry. ' +
      'Check name and gross tonnage. In revised entries, the number before the slash gives GRT. ' +
      'Give the ship name, GRT, stated method of sinking and listed day as YYYY-MM-DD in your summary. ' +
      'Use only an explicit sinking. File unresolved if unclear.' }
}

// Several profiles have a possible parallel catalog record. Never transfer
// a date to that other record. The edition joins this specific UKHO profile
// to a unique (name, year, GRT) row and an exact document fingerprint.
export async function registerShip(env, task, existing) {
  const ship = ships.get(task.slug)
  if (!ship || task.name !== ship.name || task.year !== ship.year) return
  const row = existing || await record(env, task.slug)
  if (!row || row.name !== ship.name || row.year !== ship.year) return
  const detail = JSON.parse(row.detail)
  if (!detail.redirect && detail.sources?.some(s => s.id === 'ukho' && s.name === ship.name && s.date === ship.day))
    return ship
}

const remaining = [...ships.values()].filter(s => !diaries.has(s.slug))
const held = ship => ['LACONIA', 'IKARIA'].includes(ship.name)

// Spread unpaired first readings across the day. Bound the number of D1
// lookups regardless of edition size. Never pass the candidate day or cause
// to agents. Exclude other loss dates and scuttlings by the printed proof.
export async function rotation(now) {
  const batch = 4
  const start = Math.floor(now / 3600000) * batch
  const chosen = []
  for (let i = 0; i < batch; i++) {
    const ship = remaining[(start + i) % remaining.length]
    if (held(ship)) continue
    for (const cause of Object.keys(clauses)) {
      const data = [ship.slug, ship.sources.list.url, ship.day, cause].join('|')
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)))
      if (Array.from(bytes.slice(0, 16), n => n.toString(16).padStart(2, '0')).join('') === ship.sources.list.version) {
        chosen.push(ship)
        break
      }
    }
  }
  return chosen
}

// The summary supplies a candidate to check, never the proof or public
// wording. Require one exact day and reject equivocal or negative readings.
export async function readRegister(ship, url, summary, digest) {
  const family = registerSource(ship.slug, url)
  if (!family || typeof summary !== 'string') return
  const dates = summary.match(/\b\d{4}-\d{2}-\d{2}\b/g)
  // Agents often append a separate question about survivors or hit counts. Never
  // use that question as evidence or mistake it for doubt about the day.
  const relevant = summary.split(/(?<=[.!?])\s+/).filter(s =>
    !/\b(?:crew|lifeboats?|survivors?|how many hit)\b/i.test(s) ||
    /\b(?:date|day|loss|ship|sank|sink|sinking|sunk|went down|founder\w*|torpedo\w*|shell\w*|bomb\w*|mine\w*|gunfire|demolition|engine|\d{4})\b/i.test(s))
  const words = ' ' + normalize(relevant.join(' ')).replace(/\bhours later\b/g, 'hours afterward') + ' '
  if (dates?.length !== 1 || !words.includes(' ' + normalize(ship.name) + ' ') ||
      !/\b(?:sank|sunk|foundered|went down|sinking (?:it|her) with|dates the sinking of|used bombs to sink her)\b/.test(words) ||
      /\b(?:not|never|wasn t|didn t|denied|failed|prevented|uncertain|unclear|doubt|possibly|probably|maybe|alleged|later|following day|next day|wrong|disputed|unknown|unconfirmed|unverified)\b/.test(words)) return
  const [day] = dates
  if (family === diaryHost) {
    const [, date, anchor] = diaries.get(ship.slug)
    if (day !== date || !words.includes(' ' + anchor + ' ')) return
  } else {
    // The list records losses. Require a complete, affirmative "sunk"
    // clause in the pinned edition, plus catalog-day agreement. Keep
    // known delayed/overnight losses and scuttlings out of this projection.
    if (day !== ship.day || held(ship)) return
    const tons = [...summary.matchAll(/\b(\d{1,3},\d{3}|\d{1,5})[ -]*(?:grt|gross[ -]+tons?|gross[ -]+register(?:ed)?[ -]+tons?)\b/gi)]
    if (tons.length !== 1 || Number(tons[0][1].replace(',', '')) !== ship.tons) return
    const methods = Object.keys(clauses).filter(k => clauses[k].test(words))
    if (methods.length !== 1) return
    const proof = await digest([ship.slug, ship.sources.list.url, day, methods[0]].join('|'))
    if (proof.slice(0, 32) !== ship.sources.list.version) return
  }
  return { day, predicate: 'sinking', words: [family, ship.slug, day].join('|'), overlap: '[]' }
}
