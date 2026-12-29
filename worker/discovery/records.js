// Publish an answer only after checking the documents. Keep separate questions
// for contradictions the evidence leaves open and preserve the original catalog.
const inquiry = 'https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19915.pdf'
const volume = 'https://archive.org/details/marineengineera07unkngoog/page/'
const notice = volume + 'n280/mode/1up'
const table = volume + 'n367/mode/1up'

export const records = [
  {
    slug: 'heathfield-1910-e840d1e83880',
    name: 'Heathfield',
    year: 1910,
    mission: 'lead',
    disputed: ['built'],
    credit: 'Two guest searches traced the date through a court inquiry and a shipping journal.',
    question: 'When did Heathfield launch?',
    answer: 'Edward Withy & Co. launched Heathfield at West Hartlepool on 19 September 1887.',
    evidence: [
      {
        title: 'The inquiry identifies the ship',
        text: 'The UK Hydrographic Office record gives 1875 as the build year. The 1910 inquiry identifies Heathfield by official number 94332 and says Edward Withy & Co. built her in 1887. It gives no launch day.',
        url: inquiry,
        locator: 'Inquiry No. 7403, annex, PDF p. 1',
      },
      {
        title: 'A launch notice gives the day',
        text: 'The Marine Engineer reports that the West Hartlepool yard launched the steel steamer Heathfield on 19 September. The notice gives her length as 290 feet. The inquiry gives 283.3 feet.',
        url: notice,
        locator: 'The Marine Engineer, 1 October 1887, p. 251, right column',
      },
      {
        title: 'The annual list matches the tonnage',
        text: 'The same journal lists Heathfield under Edward Withy & Co. at 2,140 gross tons, matching the catalog. Its figure of 190 nominal horsepower matches the inquiry. Neither journal entry gives an official number.',
        url: table,
        locator: 'The Marine Engineer, 1 January 1888, p. 338, top right',
      },
    ],
    followups: [
      {
        id: 'length',
        question: 'Why do the records give Heathfield’s length as both 290 and 283.3 feet?',
        method: 'Read the launch notice on p. 251. Find an original survey or builder’s plan for the West Hartlepool steamer, official number 94332. Cite the measurement labels, units and endpoints. Check whether the records distinguish overall length from registered length. Leave the difference open if the labels are missing.',
        source: notice,
      },
      {
        id: 'registry',
        question: 'Where did the 1875 build year for Heathfield come from?',
        method: 'Start with inquiry No. 7403, annex p. 1. Trace official number 94332 in the Mercantile Navy List or Lloyd’s Register and compare earlier entries for ships named Heathfield. Cite the edition and entry. Look for a documented link to the 1875 date before suggesting a mix-up.',
        source: inquiry,
      },
      {
        id: 'yard',
        question: 'What yard number did Edward Withy & Co. assign to Heathfield?',
        method: 'Use the 1887 launch list on p. 338 to identify the 2,140-gross-ton steamer. Look for an original West Hartlepool yard ledger or construction order. Match the vessel by name, date and tonnage. Cite the entry and column heading, distinguishing the yard number from official number 94332.',
        source: table,
      },
    ],
  },
]
