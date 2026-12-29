import voyages from './tail-voyages.json' with { type: 'json' }
import gauges from './tail-gauges.json' with { type: 'json' }
import ports from './tail-ports.json' with { type: 'json' }
import storms from './tail-storms.json' with { type: 'json' }
import { nearest } from './coastal-spatial.js'
import { chartLead } from './tail-charts.js'
import { logLead } from './tail-logs.js'
import { lightLead } from './tail-lights.js'

// Historical context only. Index snapshots, selection and attribution in
// research/coastal/navigation.md. Look up at most one entry from each source.
const portIndex = 'https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/WPI_Ports2017/FeatureServer/0/query'
const fields = 'World_Port_Index_Number,Main_Port_Name,Country_Code,UN_LOCODE,Latitude,Longitude'

function portLead(scope) {
  const match = nearest(ports, scope)
  if (!match) return
  const { row: [, , number, name], km } = match
  const distance = km < 1 ? 'within 1 km of' : `about ${Math.round(km)} km from`
  return {
    kind: 'port',
    name,
    km,
    summary: `The 2017 World Port Index layer places ${name} ${distance} the center. The name in a shipping list may use an older spelling.`,
    question: 'How was the port listed in the arrival columns? Compare the index name with the spelling on an older harbor chart.',
    title: `World Port Index entry ${number}`,
    publisher: 'NGA via Esri',
    url: portIndex + '?where=World_Port_Index_Number%3D' + number + '&outFields=' + fields + '&returnGeometry=false&f=pjson',
  }
}

function stormLead(scope) {
  const match = nearest(storms, scope)
  if (!match) return
  const { row: [, , id, name, date], km } = match
  return {
    kind: 'storm',
    name,
    year: Number(date.slice(0, 4)),
    km,
    summary: `The IBTrACS archive places a point on the estimated track of ${name} in this circle on ${date} UTC. This alone tells us nothing about damage or local conditions.`,
    question: 'Did any ships change course or stay in port? Compare the dates in the track table with shipping news from that week.',
    title: `${name} · ${date} (IBTrACS)`,
    publisher: 'NOAA NCEI via NCICS',
    url: 'https://ncics.org/ibtracs/index.php?name=v04r01-' + id,
  }
}

// NOAA distinguishes stations, witnesses and several types of field survey.
// Keep these separate. Neither coordinates nor heights imply ship damage.
const measures = {
  1: 'an eyewitness measurement',
  2: 'a tide gauge measurement',
  4: 'a post-event water height survey',
  5: 'a post-event runup survey',
  8: 'a post-event harbor height survey',
}

function gaugeLead(scope) {
  const match = nearest(gauges, scope)
  if (!match) return
  const { row: [, , id, name, year, type], km } = match
  const distance = km < 1 ? 'within 1 km of' : 'about ' + Math.round(km) + ' km from'
  return {
    kind: 'gauge',
    label: type === 2 ? 'Tide gauge' : 'Coastal observation',
    name,
    year,
    km,
    summary: `NOAA lists ${measures[type]} at ${name} for a tsunami event in ${year}. The archive places the observation ${distance} the center. Check the location against a chart.`,
    question: 'How was the height measured? Compare the event date with local accounts of conditions in the harbor.',
    title: `NOAA observation ${id}`,
    publisher: 'NOAA NCEI',
    url: 'https://www.ngdc.noaa.gov/hazel/view/hazards/tsunami/runup-more-info/' + id,
  }
}

// Positions in these transcriptions can be interpolated. Only use named
// places matched by the builder, and require the exact atlas identity here.
function voyageLead(towns) {
  for (const t of towns) {
    const row = voyages[t.id]
    if (!row || row[0] !== t.name || row[1] !== t.country) continue
    const [, , place, name, ref, date, collection] = row
    return {
      kind: 'voyage',
      name,
      year: Number(date.slice(0, 4)),
      summary: `The ${date} entry for ${name} lists “${place}” in the ${collection} collection. The town name is the link. Positions may be estimated, so the entry alone cannot prove a port call.`,
      question: `Find ${ref} in the logbook viewer. How does the spelling compare with charts and arrival notices from that year?`,
      title: `Offshore whaling logs · ${ref}`,
      publisher: 'Whaling History',
      url: 'https://whalinghistory.org/av/logs/aowl/?av=' + ref,
    }
  }
}

// A landing record or a shore view documents the named place. These
// sources say nothing about the presence of a wreck or a particular voyage.
const shoreDocuments = {
  'gn-2412992': {
    name: 'Kerewan',
    country: 'GM',
    label: 'Fishing survey',
    year: 2016,
    summary: 'At Kerewan Bridge, Amadou Saine interviewed fishers who mainly caught shrimp. The survey shows the riverside landing and heaps of shells left by oyster collectors.',
    question: 'Which channel did boats use at Kerewan before the bridge opened? Compare the photographs with an older river chart.',
    title: 'Identification of Fish Spawning Sites, The Gambia · pp. 15–16, figures 9–10',
    publisher: 'Ministry of Fisheries, The Gambia',
    url: 'https://www.mofwr.gm/download-file/8dc063ee-c38e-11e9-b2ca-02e599c15748#page=20',
  },
  'gn-53157': {
    name: 'Qandala',
    country: 'SO',
    label: 'Regional archive',
    summary: 'A drawing shows Qandala from the sea. A second image compares the town with Bender Khor, also called Botiala. The archive traces the illustrations to a geographical bulletin from March 1880.',
    question: 'Which buildings might a sailor have recognized from offshore? Compare the first drawing with the coastline in the second image.',
    title: 'Qandala and Botiala · images 1 and 2',
    publisher: 'Roma Tre University, Somali Studies Collection',
    url: 'https://arcadia.sba.uniroma3.it/handle/2307/5443',
  },
}

function shoreLead(towns) {
  for (const town of towns) {
    const doc = shoreDocuments[town.id]
    if (doc && doc.name === town.name && doc.country === town.country) {
      return { kind: 'shore', ...doc }
    }
  }
}

const labels = {
  log: 'Ship’s log',
  voyage: 'Voyage reference',
  chart: 'Historical chart',
  light: 'Lighthouse',
  storm: 'Storm track',
  port: 'Port index · 2017',
}

export function navigationHistory(scope, towns = []) {
  return [
    shoreLead(towns),
    voyageLead(towns),
    logLead(scope),
    chartLead(scope),
    lightLead(scope),
    gaugeLead(scope),
    stormLead(scope),
    portLead(scope),
  ].filter(Boolean).map((r) => ({ ...r, label: r.label || labels[r.kind] }))
}
