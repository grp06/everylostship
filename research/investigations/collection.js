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

export const collection = [gale, lakes, whalers, armada, cyclone, samoa, scapa, dunkirk, pearl, convoy]

// Label centres in the corresponding 640 × 456 outline, optional leader to a
// broad feature. Counts refer to ships in the essay, never to chart positions.
export const labels = {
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
