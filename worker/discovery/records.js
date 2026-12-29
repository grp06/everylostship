// Publish an answer only after checking the documents. Keep separate questions
// for contradictions the evidence leaves open and preserve the original catalog.
const inquiry = 'https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19915.pdf'
const volume = 'https://archive.org/details/marineengineera07unkngoog/page/'
const notice = volume + 'n280/mode/1up'
const table = volume + 'n367/mode/1up'
const rescue = 'https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19722.pdf'
const devon = 'https://www.kirkoid.com/thistlemor/Devon%20Newspapers%201909.pdf'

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
        question: 'How long was Heathfield?',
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
  {
    slug: 'thistlemor-1909-9d812442a747',
    name: 'Thistlemor',
    year: 1909,
    mission: 'lead',
    credit: 'A guest search matched the inquiry’s list of survivors to a Devon newspaper report.',
    question: 'How many people did Arndale rescue?',
    answer: 'Arndale rescued nine people from Thistlemor. Clement Busher said he was aboard an hour before the rescue ended.',
    evidence: [
      {
        title: 'The inquiry names nine survivors',
        text: 'The court says Arndale “picked up nine of them alive, and one dead.” Its list of those saved starts with chief engineer John T. Stephenson and ends with apprentice Andrew Minto.',
        url: rescue + '#page=3',
        locator: 'Board of Trade inquiry No. 7357, PDF pp. 3–4, “Saved”',
      },
      {
        title: 'The local paper counts the chief engineer and eight others',
        text: 'The report names Busher and Minto among the eight. The inquest jury found that George Woodburn died during the rescue. Accounts differ on exactly when he died.',
        url: devon + '#page=3',
        locator: 'Devon newspapers, “Bideford Bay Wreck”, PDF p. 3, and inquest, pp. 11–12',
      },
      {
        title: 'Busher swam with a line',
        text: 'Busher told the inquest he jumped in with a line from the boat. When he saw the boat had capsized, he caught a line from Arndale and the crew hauled him aboard. The jury commended his courage.',
        url: devon + '#page=11',
        locator: 'Devon newspapers, “Swam with a Life-Line”, PDF pp. 11–12',
      },
      {
        title: 'Why does one record say eight?',
        text: 'The UK Hydrographic Office entry says “eight men recovered by SS Arndale”. It gives no names. We can’t tell whether the count left out Busher or anyone else.',
        url: 'https://datahub.admiralty.co.uk/portal/home/item.html?id=60c0908526b844a68494c038a457e1a7',
        locator: 'UKHO, Wrecks.txt, October 2026, Thistlemor, circumstances of loss',
      },
    ],
    followups: [
      {
        id: 'log',
        question: 'What did Arndale’s master record about the rescue?',
        method: 'The National Archives lists Arndale (118857) in BT 165/461 for 2 December 1909 to 25 April 1910. The log is not online. Look for a published extract or the master’s affidavit of 27 January 1910 cited in inquiry 7357, p. 4. Quote any count and its source. The catalogue alone cannot establish what the master wrote.',
        source: 'https://discovery.nationalarchives.gov.uk/details/r/C1732320',
      },
      {
        id: 'busher',
        question: 'Did Clement Busher receive a medal for his swim?',
        method: 'Read the jury’s commendation in the inquest report, pp. 11–12. Search lifesaving award registers and Wexford newspapers for Clement Busher and the December 1909 rescue. Cite any award notice naming the ship or the swim. Praise from the jury alone does not establish a medal.',
        source: devon + '#page=11',
      },
      {
        id: 'minto',
        question: 'Did the apprentice Andrew Minto go back to sea?',
        method: 'Start with the apprentice from Gateshead named in “Bideford Bay Wreck”, p. 3. Look for a later crew agreement or a certificate of service that also lists Thistlemor. Cite the ship, date and evidence linking the two voyages. A name alone is too little to identify him.',
        source: devon + '#page=3',
      },
    ],
  },
]
