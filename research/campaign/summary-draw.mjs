// Privacy-limited test, not a process for identifying additional wrecks.
// No report content or results in this draw. Exclude previous catalog links.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

export const sha = (text) => createHash('sha256').update(text).digest('hex')

export function reports(db) {
  const records = db
    .prepare(
      `SELECT d.id,d.original,d.title,e.id edition,e.coverage AS hint FROM document d JOIN edition e ON e.document=d.id WHERE d.collection='maib' AND e.coverage GLOB '????-??-??' AND NOT EXISTS(SELECT 1 FROM citation c WHERE c.edition=e.id) AND (d.title LIKE 'Grounding of %' OR d.title LIKE 'Fire %' OR d.title LIKE 'Capsize of %' OR d.title LIKE 'Flooding of %') AND instr(lower(d.title),' and ')=0 ORDER BY d.id`,
    )
    .all()
  const selected = new Map()
  for (const r of records) {
    if (
      !/^https:\/\/www\.gov\.uk\/maib-reports\/[a-z][a-z0-9-]{3,229}$/.test(r.original) ||
      /\b(?:naval|navy|military|armed|submarines?|hms|rfa|rn|frigate|patrol|training|injur\w*|loss|crew|fatalit\w*|persons?|overboard|crane|service|coastguard|helicopter|dredging|buoy|rnli|pilot|inflatables?|lifeboat|pilotage|passengers|safety|crewmen?|divers?|unmanned|sea trials|tender|defence|rig|platform|salvage|survey|powerboat|drill|dinghy|with|warship|patrol|sailing school|ammunition|explosives|weapons|seafarer|army|admiralty|defense|missile|gunboat|destroyer|royal marines|torpedo|school|injuries|institutions?|raf|minehunter|investigating the death|inspected personnel|trainee|surveying|rnli|defence|h m s)\b/i.test(
        r.title,
      )
    )
      continue
    // Use only simple single-subject civilian headlines. Zoom levels, vessel
    // positions, exact areas and allegations are never test labels.
    const h = r.title.match(
      /^(?:Grounding of |Fire (?:on|in|in (?:the )?engine room of |on board )|Capsize of |Flooding of )(?:the )?(?:(?:[a-z][a-z-]*\/?[a-z-]* ){0,8})(?:vessel|ship|trawler|ferry|carrier|tanker|tug|dredger|coaster|steamer|boat|seiner|liner|barge|crabber|potter|yacht|cruiser|workboat) ([A-Z][A-Za-z0-9'’.-]*(?: [A-Z0-9][A-Za-z0-9'’.-]*){0,4})(?= (?:at|on|in|off|near|to|north|south|west|east|while|by|outside|when|resulting|during|alongside|close|south-west|south-east|north-west|north-east|with|following|which|passing|whilst|approaching|within|entering|after|under|before|leaving)|$)/,
    )
    if (
      !h ||
      h[1].length < 3 ||
      !/[A-Za-z]{3}/.test(h[1]) ||
      !/\b(19|20)\d\d\b/.test(r.hint) ||
      /[A-Z][a-z]+ (?:Coast|Islands|Bound|Passage|South|North|Wales|England|Point|River|Canal|Lock|Sea|Bay|Road)\b/.test(
        h[1],
      )
    )
      continue
    const id = sha('dated-summary/1/' + r.edition)
    assert(!selected.has(id))
    selected.set(id, { ...r, vessel: h[1], token: id, year: Number(r.hint.slice(0, 4)) })
  }
  return selected
}
export function assignment() {
  const db = new DatabaseSync('index.sqlite', { readOnly: true })
  try {
    const cases = reports(db)
    const keys = [...cases.keys()].sort()
    // No answer fields or URLs in assignment IDs.
    return { cases, keys, packet: { development: keys.slice(0, 12), transfer: keys.slice(12) } }
  } finally {
    db.close()
  }
}
if (import.meta.main) {
  const { keys, packet } = assignment()
  const path = new URL('summary-sample.json', import.meta.url),
    bytes = JSON.stringify(packet, null, 2) + '\n'
  if (process.argv.includes('--check')) assert.equal(bytes, readFileSync(path, 'utf8'))
  else writeFileSync(path, bytes, { flag: 'wx' })
  console.log('hash', sha(bytes), keys.length, 'primary', packet.transfer.length)
}
