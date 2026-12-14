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
      'In 1910 she carried hundreds of Japanese emigrants to Brazil. Eleven years later she struck a reef carrying coal. A diver later described an unnamed steamer with two tall masts, coal in the holds and Japanese crockery. The original plan puts the masts about 57 metres apart. No measurement from the wreck confirms that prediction.',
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
      'A US register ties the former minesweeper MSC(O)-49 to Calico, official number 536292. A boat matching her build year and tonnage burned and sank under tow in December 1974. Her name remained in later registers. An uncancelled certificate alone can explain that.',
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
      'A diver transcribed three numbers on a plate. The first, 2619, appears in the register for Oceanic First. That ship became Luigi Grimaldi and later Riviera Sky. An earlier diver also mentioned the name. The recorded loss is nearly 100 kilometres away and the original plate photograph is still missing.',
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
      'Two steamships were lost on the same day. Exchanging their labels brings surveyed lengths much closer to the registers. But one debris field looks much too wide, and a third steamer, Harriet, complicates the comparison. A distinctive engine or boiler could settle the question.',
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
      'A 1929 survey sheet names Albert Soper near wreckage charted without a name in 2007. A Coast Guard account describes the crew deliberately beaching the leaking ship. A shipbuilding history gives a different loss in the Bahamas. The material on the seabed remains unidentified.',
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
      'A Blackpool excursion steamer was taken into naval service and lost in 1917. Civilian plans preserve the machinery layout. Wartime changes could make that layout misleading. The ship carried the British official number 104238.',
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
      'An explosion destroyed this yacht in 1913. The reported lengths disagree, but two Standard engines could be a better identifying feature than a length alone. The distinction between registered length and overall length matters.',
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
      'A tug went down after water extinguished the fire under her boiler. Four people were rescued. An earlier naval career under another name may be the key to matching her to other records.',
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
      'A French coal ship was attacked on the night of 29 April. A submarine diary records several attacks close together. Distinguishing the times and the reported damage may help identify which part of the hull investigators should expect.',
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
      'A yacht struck an older steamer’s boiler at night. An annual loss table gives March 28. A Coast Guard report appears to have arrived before that date. Four days could change how the incident lines up with tide and moonlight.',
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
        ? 'One collision. Three dates. Which is right?'
        : c.id === cargo
          ? 'Can a rescue photograph put a name to an unnamed loss?'
          : 'What happened around ' + c.date + '?',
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
    question: c.date ? 'Can you identify the unnamed vessel or correct the loss record?' : c.title,
    anchors: c.anchors || [c.name, ...(additionalAnchors[c.id] || [])],
    story: c.story,
    recorded: c.date,
    measurements: c.details,
    brief,
    sources: c.sources,
  })),
)
export const fields = {
  vessel: 'Vessel name',
  alias: 'Former name',
  built: 'Year built',
  lost: 'Year of loss',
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
      'A nameless timber ship, a collision in fog and three different dates. Could the ship have been Sleipner?',
    gap: 'A dated harbor log, insurer’s report or contemporary shipping notice could distinguish the collision from a later report. The inventory may describe an already documented casualty.',

    summary:
      'The timber, fog and colliding ship point to Sleipner. Lloyd’s gives 9 July 1976, the inventory 12 July 1976 and a later paper 9 July 1975. Seek a contemporary port or insurance record and separate collision from reporting dates.',
    title: 'One collision, three dates',
    sources: [
      [
        '12 July 1976',
        'UK Hydrographic Office',
        'The unnamed 500 gross ton motor vessel carried timber. The report describes heavy fog, a collision with Marceli Nowotko and a grounding. The note cites Lloyd’s List of 15 July.',
        archive,
      ],
      [
        '9 July 1976',
        'Lloyd’s Register · p. 38',
        'The casualty return names Sleipner, built in 1965, and lists the same 500 gross tons, cargo and collision partner. The ship was beached and broke in two on 21 August.',
        'https://archive.org/download/HECCR1890/1976.pdf#page=35',
      ],
      [
        '9 July 1975',
        'Benedykt Hac · 2016, p. 101',
        'The study names both vessels and describes the timber and fog, but its abstract gives a different year. The ship was already known to researchers.',
        'https://bibliotekanauki.pl/articles/111504.pdf',
      ],
    ],
  },
  [cargo]: {
    candidate: 'Dai Lung',
    title: 'The ship in the rescue photograph',
    intro:
      'A timber carrier lost in a storm left a blank name in one inventory. Its route and tonnage led us to a casualty return, then to a photograph taken as the ship went down.',
    summary:
      'Dai Lung appears to match the route, cargo, tonnage and loss date. Look for a 1968 build, a 106.7 m length and the ship’s registry number in an independent ship register. Check for an earlier published link.',
    gap: 'Find an independent register entry for Dai Lung built in 1968. Does its recorded length match 106.7 metres? A difference could reflect how the vessel was measured. The rescue was already documented. We’re testing whether the unnamed entry describes that same ship.',
    sources: [
      [
        '21 November 1983',
        'UK Hydrographic Office',
        'The entry gives a route from Sabah to Kaohsiung, a cargo of timber, 4,016 gross tons and a length of 106.7 metres. Water came in during heavy weather. The crew abandoned ship.',
        archive,
      ],
      [
        'A name in the original table',
        'Lloyd’s Register · 1983, PDF page 66',
        'The searchable text separated the names from the figures. In the image of the table, the row for Dai Lung lists 4,016 gross tons, logs, the same route and a leak in heavy weather. It gives a build year of 1968.',
        'https://archive.org/download/HECCR1890/1983.pdf#page=66',
      ],
      [
        'Twenty-three survivors',
        'US Navy · All Hands, May 1984, p. 43',
        'The magazine reports that USS Kirk rescued 23 people from Dai Lung. Two others died. The caption dates the photograph of the listing ship to 21 November 1983.',
        'https://archive.org/stream/allhands8041unit/allhands8041unit_djvu.txt#:~:text=USS%20Kirk%20To%20The%20Rescue',
      ],
      [
        'The photograph',
        'Frank Jett · US Navy, via Wikimedia Commons',
        'The photograph shows the ship heeling over in heavy seas. It illustrates the loss. It cannot by itself connect the ship to the inventory.',
        'https://commons.wikimedia.org/wiki/File:Taiwanese_merchant_ship_Dai_Lung_sinking_in_the_South_China_Sea_in_November_1983.jpg',
      ],
    ],
  },
}
