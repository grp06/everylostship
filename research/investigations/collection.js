import gale from './cases/gale.json' with { type: 'json' }
import armada from './cases/armada.json' with { type: 'json' }
import cyclone from './cases/cyclone.json' with { type: 'json' }
import whalers from './cases/whalers.json' with { type: 'json' }
import samoa from './cases/samoa.json' with { type: 'json' }
import lakes from './cases/lakes.json' with { type: 'json' }
import scapa from './cases/scapa.json' with { type: 'json' }
import dunkirk from './cases/dunkirk.json' with { type: 'json' }
import pearl from './cases/pearl.json' with { type: 'json' }
import convoy from './cases/convoy.json' with { type: 'json' }
import titanic from './cases/titanic.json' with { type: 'json' }
import franklin from './cases/franklin.json' with { type: 'json' }
import trafalgar from './cases/trafalgar.json' with { type: 'json' }
import nile from './cases/nile.json' with { type: 'json' }
import jutland from './cases/jutland.json' with { type: 'json' }
import coronel from './cases/coronel.json' with { type: 'json' }
import halifax from './cases/halifax.json' with { type: 'json' }
import mataafa from './cases/mataafa.json' with { type: 'json' }
import huron from './cases/huron.json' with { type: 'json' }
import antarctic from './cases/antarctic.json' with { type: 'json' }
import pedestal from './cases/pedestal.json' with { type: 'json' }
import crete from './cases/crete.json' with { type: 'json' }
import midway from './cases/midway.json' with { type: 'json' }
import savo from './cases/savo.json' with { type: 'json' }
import tsushima from './cases/tsushima.json' with { type: 'json' }
import java from './cases/java.json' with { type: 'json' }
import darwin from './cases/darwin.json' with { type: 'json' }
import wahine from './cases/wahine.json' with { type: 'json' }
import goodwin from './cases/goodwin.json' with { type: 'json' }
import sable from './cases/sable.json' with { type: 'json' }

export const collection = [
  gale,
  titanic,
  franklin,
  lakes,
  trafalgar,
  wahine,
  whalers,
  pedestal,
  sable,
  armada,
  darwin,
  mataafa,
  antarctic,
  tsushima,
  halifax,
  cyclone,
  scapa,
  goodwin,
  midway,
  coronel,
  samoa,
  crete,
  nile,
  huron,
  dunkirk,
  savo,
  jutland,
  pearl,
  java,
  convoy,
]

export const themes = {
  Storms: [gale, lakes, cyclone, samoa, mataafa, huron],
  'Wrecks & rescues': [titanic, wahine, halifax, goodwin, sable],
  'Polar voyages': [franklin, whalers, antarctic],
  'Convoys & evacuations': [pedestal, crete, dunkirk, convoy],
  'Naval history': [
    trafalgar,
    armada,
    darwin,
    tsushima,
    scapa,
    midway,
    coronel,
    nile,
    savo,
    jutland,
    pearl,
    java,
  ],
}

// Label centres in the corresponding 640 × 456 outline, optional leader to a
// broad feature. Counts refer to ships in the essay, never to chart positions.
export const labels = {
  titanic: { 'North Atlantic': [337, 246] },
  halifax: { 'Halifax Harbour': [320, 221] },
  franklin: { 'Canadian Arctic': [320, 200] },
  antarctic: { 'Weddell Sea': [472, 163], 'Ross Sea': [157, 277], 'South Shetlands': [330, 64, 431, 84] },
  trafalgar: { 'Gulf of Cádiz': [290, 214] },
  nile: { 'Aboukir Bay': [314, 194] },
  jutland: { 'North Sea': [292, 182] },
  coronel: { Chile: [199, 75], Falklands: [462, 315] },
  mataafa: {
    Duluth: [121, 321],
    'North Shore': [151, 183, 167, 213],
    'Apostle Islands': [292, 300, 228, 298],
    'Isle Royale': [408, 192],
    'Thunder Bay': [326, 61, 343, 115],
  },
  huron: { 'Lake Superior': [155, 88], 'Lake Huron': [409, 194], 'Lake Michigan': [145, 289] },
  pedestal: { 'Algerian coast': [144, 205], 'Sicily Channel': [387, 222], Malta: [518, 301] },
  crete: {
    'West Crete': [108, 75, 161, 114],
    'East Crete': [313, 78, 260, 124],
    Sfakia: [195, 190, 176, 134],
    'Egyptian coast': [455, 316, 476, 377],
  },
  midway: { Midway: [199, 222] },
  savo: { 'Solomon Islands': [302, 198] },
  tsushima: { 'Tsushima Strait': [364, 240], 'Korean coast': [188, 100, 254, 145] },
  java: { 'Java Sea': [315, 111], 'Sunda Strait': [131, 228, 157, 204], 'Bali Strait': [423, 296, 396, 269] },
  darwin: { 'Darwin Harbour': [306, 200] },
  wahine: { 'Northern coast': [407, 60], 'Cook Strait': [389, 199], 'South Island': [221, 299] },
  goodwin: { 'Goodwin Sands': [325, 208] },
  sable: { 'Sable Island': [333, 259] },
  gale: {
    'North Sea': [490, 106],
    'Irish Sea': [187, 190, 273, 190],
    'North Wales': [404, 270, 299, 238],
    Cornwall: [185, 358, 279, 372],
  },
  armada: {
    Donegal: [260, 70, 318, 96],
    Clare: [215, 335, 296, 322],
    Sligo: [408, 167, 320, 163],
    Mayo: [168, 192, 260, 190],
    Antrim: [487, 80, 410, 100],
  },
  cyclone: {
    'Bay of Bengal': [258, 370],
    'Lower Hooghly': [201, 206, 312, 200],
    Calcutta: [416, 81, 353, 117],
  },
  lakes: {
    'Lake Superior': [155, 88, 208, 123],
    'Lake Huron': [409, 194, 339, 239],
    'Lake Erie': [473, 358, 420, 339],
    'Lake Michigan': [145, 289, 221, 272],
  },
  whalers: { 'Chukchi Sea': [228, 98] },
  samoa: { 'Apia Harbour': [390, 120, 349, 219] },
  scapa: { Orkney: [363, 205] },
  pearl: { Oʻahu: [291, 225] },
  dunkirk: {
    'English Channel': [174, 93],
    'Belgian coast': [515, 78, 517, 187],
    'Dunkirk beaches': [479, 282, 410, 225],
    'Dunkirk harbour': [240, 364, 360, 234],
  },
  convoy: {
    'Barents Sea': [222, 151],
    'Novaya Zemlya': [495, 79, 478, 151],
    'White Sea approaches': [264, 323, 291, 363],
  },
}
