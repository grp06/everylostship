// Case and path IDs are permanent references in the research log.
import { losses } from './inventory.js'
export const archive =
  'https://datahub.admiralty.co.uk/portal/home/item.html?id=60c0908526b844a68494c038a457e1a7'
export const pilot = 'loss-19760712'
export const cargo = 'loss-19831121'
const originals = [
  {
    id: 'ryojun',
    name: 'Ryojun Maru',
    year: 1921,
    region: 'Southeast Asia',
    type: 'Steamship',
    title: 'Can two masts identify a missing steamer?',
    story:
      'She took hundreds of Japanese emigrants to Brazil in 1910 and hit a reef carrying coal in 1921. A diver described an unnamed steamer with coal, Japanese crockery and two tall masts. Were they about 57 metres apart, as her plans suggest?',
    sources: [
      ['Shipyard drawing', 'https://heritage.lrfoundation.org.uk/collections/archive/110465766'],
      ['Loss telegrams', 'https://heritage.lrfoundation.org.uk/collections/archive/111163519'],
    ],
    claims: [
      [
        'rig',
        'The ship still had the original two-mast layout in 1921.',
        'Find a dated photo, refit record or survey under Ryojun Maru, Riojun Maru or Port Hunter. Check yard 313 and official number 101958. Look for altered masts.',
      ],
      [
        'depth',
        'The ship came to rest in much deeper water than the reef she struck.',
        'Find an independent contemporary account of the loss on 28 May 1921. Distinguish the stranding from the sinking. Compare depths only.',
      ],
    ],
  },
  {
    id: 'lorikeet',
    name: 'USS Lorikeet',
    year: 1974,
    region: 'Florida',
    type: 'Minesweeper',
    title: 'Did a wartime minesweeper sail again?',
    story:
      'A US register lists the old minesweeper MSC(O)-49 as Calico, official number 536292. A boat of the same age and tonnage burned and sank under tow in December 1974. Calico still appears in later registers. Did only the paperwork survive?',
    sources: [
      ['US register, page 1913', 'https://books.google.com/books?id=JCufyZuqdHcC&pg=PA1913'],
      ['Casualty return, page 35', 'https://archive.org/download/HECCR1890/1975.pdf#page=34'],
    ],
    claims: [
      [
        'voyage',
        'Calico 536292 sailed after 29 December 1974.',
        'Find a voyage, landing, salvage or repair after the reported loss. Check call sign WYZ6134. Distinguish registration from an actual event. Look for namesakes.',
      ],
      [
        'fire',
        'The Calico lost in December 1974 was the former USS Lorikeet.',
        'Find a contemporary fire, towing or insurance record linking the casualty to the official number or uniquely identifying this former minesweeper. Check alternative Calicos.',
      ],
    ],
  },
  {
    id: 'riviera',
    name: 'Riviera Sky',
    year: 1986,
    region: 'Southeast Asia',
    type: 'Bulk carrier',
    title: 'Whose number was on the brass plate?',
    story:
      'A diver copied three numbers off a plate. The first, 2619, fits Oceanic First, later Luigi Grimaldi and then Riviera Sky. Another diver mentioned that name too. The report puts the loss nearly 100 kilometres away. The plate photo is missing.',
    sources: [
      ['Oceanic First, 1967', 'https://archive.org/details/HECROS1968MZ/page/n447/mode/1up'],
      ['Riviera Sky, 1985', 'https://archive.org/details/HECROS1986PZ/page/n484/mode/1up'],
    ],
    claims: [
      [
        'plate',
        'All three reported plate values fit the same ship before it was renamed Riviera Sky.',
        'Check 2619, 30762.85 and 55579 long tons against older registers. Test whether the last field could be deadweight, and whether other ships fit.',
      ],
      [
        'tonnage',
        'The same vessel changed registered gross tonnage before 1980.',
        'Check the editions either side of the apparent change from about 30763 to 30370. Trace IMO 6701498 and shipyard number 876. Look for measurement or reconstruction records.',
      ],
    ],
  },
  {
    id: 'hebe',
    name: 'Hébé & Khartoum',
    year: 1916,
    region: 'North Sea',
    type: 'Steamships',
    title: 'Did two wrecks trade names?',
    story:
      'Two steamships sank the same day. Swap their names and the lengths fit better. One debris field still looks too wide. Could it belong to a third ship, Harriet? An engine or boiler might tell us.',
    sources: [
      ['Hébé, Lloyd’s Register', 'https://archive.org/details/HECROS1915ST/page/n471/mode/1up'],
      ['Khartoum, Lloyd’s Register', 'https://archive.org/details/HECROS1915ST/page/n585/mode/1up'],
    ],
    claims: [
      [
        'boilers',
        'Hébé was fitted with two boilers at the time of her loss.',
        'Check contemporary shipbuilding records, French machinery specifications and refits, especially her raised quarterdeck. Distinguish sister ships.',
      ],
      [
        'engine',
        'The Khartoum lost on 26 March 1916 had an Amos & Smith engine.',
        'Trace British official number 110734, call sign JDQT. Check the other ship of the same name against a casualty or yard document.',
      ],
    ],
  },
  {
    id: 'soper',
    name: 'Albert Soper',
    year: 1920,
    region: 'Florida',
    type: 'Freighter',
    title: 'Can a handwritten name restore a wreck’s identity?',
    story:
      'A 1929 survey sheet names Albert Soper near a wreck left unnamed in 2007. The Coast Guard says the crew beached the leaking ship. A shipbuilding history puts the loss in the Bahamas. Which account fits?',
    sources: [
      ['Coast Guard record', 'https://catalog.archives.gov/id/583107305?objectPage=986'],
      ['Shipyard history', 'https://navalmarinearchive.com/sbh/shipyards/19thcentury/robertson.html'],
    ],
    claims: [
      [
        'loss',
        'The 1920 Florida stranding was the final loss of Albert Soper.',
        'Trace the Nassau steamer from Jacksonville to Havana. Seek salvage, later voyages or a registry closure. Resolve the Governor’s Harbor account.',
      ],
      [
        'rescue',
        'All 19 aboard reached shore before the Coast Guard was called.',
        'Check September 24 to 26, 1920 in contemporary press, keeper reports or rescue records. Distinguish passengers and crew from later transport.',
      ],
    ],
  },
  {
    id: 'queen',
    name: 'Queen of the North',
    year: 1917,
    region: 'North Sea',
    type: 'Paddle steamer',
    title: 'What survived the conversion to a minesweeper?',
    story:
      'This Blackpool steamer joined the navy and sank in 1917. We have her civilian plans and British official number 104238. What did the navy change?',
    sources: [
      ['1910 register, p. 416', 'https://www.crewlist.org.uk/images/MNL1910/MNL1910_0416.gif'],
      ['1915 register, p. 481', 'https://www.crewlist.org.uk/images/MNL1915/MNL1915_0481.gif'],
      [
        'Engineering drawing',
        'https://archive.org/details/sim_engineer_july-5-december-27-1895_80/page/n460/mode/1up',
      ],
    ],
    claims: [
      [
        'paddle',
        'The ship retained her original paddle machinery during wartime service.',
        'Check requisition records, refit descriptions and dated photographs. Exclude other ships with the name. Do not search for site positions.',
      ],
      [
        'power',
        'The ship’s registered engine power before requisition was 350 nominal horsepower.',
        'The 1910 register gives “350 Pa.” Can a contemporary source explain what the rating means? Check Laird Brothers yard 605 and distinguish nominal from indicated horsepower.',
      ],
    ],
  },
  {
    id: 'huntress',
    name: 'Huntress',
    year: 1913,
    region: 'Florida',
    type: 'Motor yacht',
    title: 'Why do three accounts disagree on the length?',
    story:
      'An explosion destroyed this yacht in 1913. Some records may give her registered length, others her full length. Could two Standard engines be a better clue?',
    sources: [
      ['1913 newspaper', 'https://www.loc.gov/resource/sn93063916/1913-01-08/ed-1?sp=1'],
      ['Yacht registers', 'https://research.mysticseaport.org/indexes/yacht-registers/'],
    ],
    claims: [
      [
        'engines',
        'Huntress still had two Standard gasoline engines when she was lost.',
        'Find contemporary photographs, builders’ records or engine reports for yacht 203683, KVRM. Check for later replacements.',
      ],
      [
        'length',
        'The conflicting dimensions can be explained by different measurement conventions.',
        'Compare the builder and registry lengths in feet. Check endpoints, edition dates and evidence of alterations rather than averaging them.',
      ],
    ],
  },
  {
    id: 'coquet',
    name: 'Coquet',
    year: 1926,
    region: 'Florida',
    type: 'Tug',
    title: 'Which tug sank as Walborg Potter?',
    story:
      'The tug sank after water put out her boiler fire. Four people were rescued. Did she serve in the navy under another name?',
    sources: [
      [
        'Naval history',
        'https://www.history.navy.mil/research/histories/ship-histories/danfs/c/coquet.html',
      ],
      [
        'Merchant vessels, 1925',
        'https://www.ibiblio.org/hyperwar/AMH/USMM/Annual_List/1925.pdf#page=220',
      ],
    ],
    claims: [
      [
        'name',
        'The tug Walborg Potter was previously the naval tug Coquet.',
        'Find the registry number through the name change and compare the owner, yard and build year.',
      ],
      [
        'rescue',
        'All four crew members were taken aboard the towing tug on 9 November 1926.',
        'Look for contemporary shipping news, crew statements or Coast Guard records. Separate the time of the rescue from the time of sinking.',
      ],
    ],
  },
  {
    id: 'somme',
    name: 'La Somme',
    year: 1918,
    region: 'English Channel',
    type: 'Collier',
    title: 'Can two attacks be told apart?',
    story:
      'A submarine’s diary lists several attacks on the night of 29 April. Which one fits the damage to this French coal ship?',
    sources: [
      ['Inquiry transcription', 'https://forum.pages14-18.com/viewtopic.php?t=44961'],
      ['British wartime clock changes', 'https://www.webexhibits.org/daylightsaving/uk.html'],
    ],
    claims: [
      [
        'coal',
        'La Somme was carrying both coal and briquettes from Swansea to Dieppe.',
        'Find cargo or departure documentation in French and British archives. Check the voyage against other ships attacked that night.',
      ],
      [
        'bow',
        'The bow separated from the rest of the ship during the sinking.',
        'Find survivor testimony, salvage accounts or contemporary descriptions of the damage. Compare with a competing vessel or a translation of the French inquiry.',
      ],
    ],
  },
  {
    id: 'dorothy',
    name: 'Dorothy L.',
    year: 1928,
    region: 'Florida',
    type: 'Motor yacht',
    title: 'How could a report predate an accident?',
    story:
      'The yacht hit an old steamer’s boiler at night. One record says March 28, but the Coast Guard seems to have heard about it earlier. Four days would change the tide and moonlight.',
    sources: [
      ['Coast Guard record', 'https://catalog.archives.gov/id/621079790?objectPage=3079'],
      ['Annual loss table', 'https://www.ibiblio.org/hyperwar/AMH/USMM/Annual_List/1929.pdf#page=911'],
    ],
    claims: [
      [
        'date',
        'The accident took place on Saturday, March 24, 1928.',
        'Find an independent dated source for yacht 210649. Separate report date, receipt date and casualty date. Exclude boat 226677.',
      ],
      [
        'boiler',
        'An exposed boiler from a previous wreck caused the loss.',
        'Check the master’s account against local newspapers and lighthouse reporting. Distinguish a boiler from other obstructions without sharing locations.',
      ],
    ],
  },
]
const additionalAnchors = {
  lorikeet: ['Calico', '536292'],
  riviera: ['Oceanic First', 'Luigi Grimaldi', '2619'],
  hebe: ['Hébé', 'Khartoum', 'Harriet'],
  queen: ['Blackpool', '104238'],
}
export const cases = [
  ...losses.map((c) => ({
    ...c,
    title:
      c.id === pilot
        ? 'When did the ships collide?'
        : c.id === cargo
          ? 'Can a rescue photo tell us which ship sank?'
          : 'Which ship matches the ' + c.type.toLowerCase() + ' reported on ' + c.date + '? Check ' + (c.details?.join(' and ') || 'the voyage') + ' against another record.',
    sources: [['UK Hydrographic Office · October 2026', archive]],
    claims: [],
  })),
  ...originals,
]
export const paths = [
  [
    'open',
    'Follow the strongest lead',
    'Start with the mystery. Propose your own explanation, identify a candidate, or find evidence that eliminates one.',
  ],
  [
    'press',
    'Newspapers',
    'Look for contemporary reporting, especially in the local language. Distinguish an original dispatch from its reprints.',
  ],
  [
    'fleet',
    'Ship registers',
    'Compare names, tonnage, dimensions, official numbers and owners. Look for namesakes, changes of name and changes of flag.',
  ],
  [
    'loss',
    'Casualty lists',
    'Search casualty returns and maritime inquiries. Reconstruct the timeline from dated events, allowing for publication delays and transcription errors.',
  ],
  [
    'voyage',
    'Voyage history',
    'Reconstruct the last voyage, cargo, tow, crew or rescue from departure lists, port reports and other ships.',
  ],
  [
    'prior',
    'Earlier research',
    'Look for an existing identification or correction. Trace it to its earliest source. What evidence could overturn it?',
  ],
]
export const missions = cases.flatMap((c) =>
  paths.map(([key, lane, brief]) => ({
    id: c.id + ':' + key,
    ship: c.id,
    name: c.name,
    year: c.year,
    region: c.region,
    type: c.type,
    lane,
    question: c.title,
    topic: c.date ? 'identity' : 'connection',
    anchors: c.anchors || [c.name, ...(additionalAnchors[c.id] || [])],
    story: c.story,
    recorded: c.date,
    measurements: c.details,
    brief,
    sources: c.sources,
  })),
)
export const fields = {
  answer: 'Answer to the question',
  vessel: 'Vessel name',
  alias: 'Former name',
  built: 'Year built',
  lost: 'Year of loss',
  attack: 'Attack date',
  sinking: 'Sinking date',
  tons: 'Gross tons',
  length: 'Length in metres',
  number: 'Official number',
}
export const gaps = {
  identity: 'Confirm the vessel’s identity',
  dates: 'Reconcile the dates',
  namesake: 'Exclude a namesake',
  primary: 'Find a primary source',
  voyage: 'Trace the voyage',
  dimensions: 'Compare dimensions',
  earlier: 'Check for earlier identifications',
  translation: 'Check the original language',
}
export const studies = {
  [pilot]: {
    candidate: 'Sleipner',
    intro:
      'A ship carrying timber ran aground in thick fog. We think it was Sleipner. So why do the dates disagree?',
    gap: 'Can you find a port log or insurance report? One date might be when the news came in.',

    summary:
      'The timber, fog and colliding ship point to Sleipner. Lloyd’s gives 9 July 1976, the inventory 12 July 1976 and a later paper 9 July 1975. Seek a contemporary port or insurance record and separate collision from reporting dates.',
    title: 'One collision, three dates',
    sources: [
      [
        '12 July 1976',
        'UK Hydrographic Office',
        'A timber ship of 500 gross tons collided with Marceli Nowotko in fog. The record cites Lloyd’s List of 15 July but leaves the ship’s name blank.',
        archive,
      ],
      [
        '9 July 1976',
        'Lloyd’s Register · p. 38',
        'Lloyd’s names Sleipner, built in 1965. The tonnage, cargo and other ship all match. Sleipner broke in two on 21 August.',
        'https://archive.org/download/HECCR1890/1976.pdf#page=35',
      ],
      [
        '9 July 1975',
        'Benedykt Hac · 2016, p. 101',
        'A later study names both ships and mentions the timber and fog. Its abstract puts the collision a year earlier.',
        'https://bibliotekanauki.pl/articles/111504.pdf',
      ],
    ],
  },
  [cargo]: {
    candidate: 'Dai Lung',
    title: 'The ship in the rescue photograph',
    intro:
      'The route and cargo led us to a name, Dai Lung. Then we found a photo of the ship going down.',
    summary:
      'Dai Lung appears to match the route, cargo, tonnage and loss date. Look for a 1968 build, a 106.7 m length and the ship’s registry number in an independent ship register. Check for an earlier published link.',
    gap: 'Can you find the 1968 Dai Lung in another register? Check for a length of 106.7 metres and how it was measured.',
    sources: [
      [
        '21 November 1983',
        'UK Hydrographic Office',
        'The crew abandoned a timber ship in a storm en route from Sabah to Kaohsiung. The record gives 4,016 gross tons and 106.7 metres, but no name.',
        archive,
      ],
      [
        'The missing name',
        'Lloyd’s Register · 1983, PDF page 66',
        'The searchable text mixed up the rows. The scan shows a match for the route, cargo, tonnage and leak in rough seas. The name is Dai Lung, built in 1968.',
        'https://archive.org/download/HECCR1890/1983.pdf#page=66',
      ],
      [
        'Twenty-three survivors',
        'US Navy · All Hands, May 1984, p. 43',
        'USS Kirk rescued 23 people from Dai Lung. Two others died. The photo caption gives the same date as the unnamed record.',
        'https://archive.org/stream/allhands8041unit/allhands8041unit_djvu.txt#:~:text=USS%20Kirk%20To%20The%20Rescue',
      ],
      [
        'The photograph',
        'Frank Jett · US Navy, via Wikimedia Commons',
        'That’s Dai Lung listing in heavy seas. Is it the ship in the unnamed record?',
        'https://commons.wikimedia.org/wiki/File:Taiwanese_merchant_ship_Dai_Lung_sinking_in_the_South_China_Sea_in_November_1983.jpg',
      ],
    ],
  },
}
