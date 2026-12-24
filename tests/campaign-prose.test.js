import test from 'node:test'
import assert from 'node:assert/strict'
import { eventReading, inspectPassage, seriesOf } from '../worker/campaign-prose.js'
import { mexico, first } from './campaign-kit.js'
const schooner = { vessel: 'Mexico', craft: 'Schooner', catalogDate: '1914-02-20', year: 1914 }
const ship = { vessel: 'Eastland', catalogDate: '1915-07-24', year: 1915 }
const anchor = 'On July 24, 1915, the steamship Eastland partially capsized in the Chicago River.'
const day = 'on 20 February 1914'
const loss = 'The schooner Mexico ran aground ' + day
const verify = (s, b = schooner, p = [s]) => inspectPassage(b, s, p)
const field = (s, f = 'grounding.date') => verify(s)?.claims?.[f]
const missing = (s, b = schooner) => assert.equal(verify(s, b)?.confidence === 'reading', false, s)
test('replay rescue, incident and destination from development', () => {
  const rescue =
    'On the 20 February 1914 fourteen volunteers set out to rescue the crew of the Norwegian schooner Mexico which had been driven onto rocks off the Irish coast.'
  missing(rescue)
  assert.equal(field(first), '1914-02-20')
  assert.equal(field(first, 'grounding.region'), 'County Wexford')
  const victims =
    anchor.slice(0, -1) +
    ', resulting in the deaths of over 800 passengers: workers on their way to an outing in Michigan City, IN.'
  assert.deepEqual(verify(victims, ship).claims, {
    'capsizing.year': '1915',
    'capsizing.date': '1915-07-24',
    'vessel.craft': 'steamship',
    'capsizing.water': 'Chicago River',
  })
  const end =
    'The SS Eastland overturned in the Chicago River on July 24, 1915, and took the lives of 844 people who had gathered for an outing.'
  assert.deepEqual(verify(end, ship).claims, {
    'capsizing.year': '1915',
    'capsizing.date': '1915-07-24',
    'capsizing.water': 'Chicago River',
  })
  missing(end.replace('844 people', '844 people who later sank'), ship)
  missing(end.replace('844 people', '844 people in the 1918 incident'), ship)
  missing(end.replace('844 people', '844 people but the date is disputed'), ship)
  const two = anchor + ' It was rescued not by the fire department, but by a private vessel.'
  assert.deepEqual(verify(anchor, ship, [two]).claims, verify(anchor, ship).claims)
  assert.equal(verify(two, ship).confidence, 'passage')
  const grounding =
    'Suevic ran aground at full speed on 17 March 1907 and despite attempts to get her off the ship remained stuck.'
  assert.equal(
    eventReading({ vessel: 'Suevic', year: 1907, catalogDate: '1907-03-17' }, grounding)?.claims[
      'grounding.date'
    ],
    '1907-03-17',
  )
})

test('transitive verbs, qualifications, candidate identity, namesakes, ambiguity and dates that modify another stage', () => {
  const misleading = [
    'The schooner Mexico was rescued on 20 February 1914 after she ran aground.',
    'On 20 February 1914 an inquiry opened into the stranding of the schooner Mexico.',
    'The grounding of the schooner Mexico was reported in Ireland on 20 February 1914.',
    'The passengers of the schooner Mexico drowned on 20 February 1914 after she ran aground.',
    'Accounts deny the schooner Mexico ran aground in the Irish Sea on 20 February 1914.',
    'The schooner Mexico was not stranded in Ireland on 20 February 1914.',
    'The schooner Mexico was rescued on 20 February 1914 though she grounded in Ireland yesterday.',
    'It is believed the schooner Mexico sank on 20 February 1914.',
    'The rescue schooner Mexico helped the schooner Ada which grounded on 20 February 1914.',
    'On 20 February 1914 the vessel Mexico sank another ship.',
    'On 20 February 1914 the vessel Mexico sank three fishing boats.',
    'On 20 February 1914 the ship Mexico was lost from the convoy, but was later seen.',
    'On 20 February 1914 the schooner Mexico only narrowly avoided being stranded in Ireland.',
    'On 20 February 1914 the schooner Mexico was stranded in a model of the Irish Sea.',
    'On 20 February 1914 the schooner Mexico appeared to have run aground off Ireland.',
    'On 20 February 1914 the schooner Mexico reportedly stranded in the Irish Sea.',
    'On 20 February 1914 the schooner Mexico may have grounded in the Irish Sea.',
    'On 20 February 1914 the schooner Mexico was supposedly sunk in the Atlantic.',
    'The schooner Mexico ran aground near Ireland on 18 or 20 February 1914.',
    'The schooner Mexico ran aground on 18-20 February 1914.',
    'The schooner Mexico ran aground in Ireland between 18 and 20 February 1914.',
    'The schooner Mexico ran aground off County Cork, was rescued on 20 February 1914.',
    'On 20 February 1914, the schooner Mexico II ran aground off Ireland.',
    'The schooner Mexico, a museum model, ran aground on 20 February 1914.',
    'On 20 February 1914, the schooner Mexico was lost in a fictional storm.',
    'The schooner Mexico was seen on 20 February 1914. She sank in the Irish Sea.',
    loss.replace('1914', '1913'),
    loss.replace('1914', '1915'),
    loss.replace('20 February', '30 February'),
    loss.replace('20 February', '18 Septober'),
    loss.replace('schooner', 'steamer'),
    loss.replace('Mexico', 'Mexico City'),
    loss.replace('1914', '1914 or 1913'),
    loss.replace('Mexico', 'New Mexico'),
    'The steamship Mexico was driven ashore on 20 February 1914 during a fog.',
    'The schooner Mexico rescued the crew of the schooner Ada, lost on 20 February 1914.',
    'The schooner Mexico that was stranded on 20 February 1914 was a modern replica.',
    'The schooner Mexico sank near Ireland on 20 February 1914 in a newspaper story that was later disproved.',
    'The schooner Mexico was wrecked in a hypothetical storm on 20 February 1914.',
    'The schooner Mexico foundered in an imaginary storm on 20 February 1914.',
    'On February 20, 1914, Mexico was lost in an election.',
    'The schooner Mexico was lost in an auction on 20 February 1914.',
    'Early on February 19 the schooner Mexico ran aground off Ireland on February 20, 1914.',
    'The schooner Mexico probably ran aground in Ireland on 20 February 1914.',
    'The ship Mexico did not sink in the Irish Sea. It was grounded on 20 February 1914.',
    'On 20 February 1914 the schooner Mexico would have run aground in Ireland.',
    'The TV show said Mexico ran aground in the Irish Sea on 20 February 1914.',
    'At a meeting on 20 February 1914, the grounding of the Mexico was explained to the survivors.',
    'The grounding of the schooner Mexico on 20 February 1914 was a hoax.',
    'The stranding of the Mexico on February 20, 1914 was actually a mistake.',
    'The wreck of the Mexico was found on February 20, 1914 in Ireland.',
    'The schooner Mexico was registered in Ireland on February 20, 1914 and ran aground.',
    'On 20 February 1914 the schooner Mexico ran aground but the date is disputed.',
    'On 20 February 1914 the schooner Mexico ran aground. That claim has been debunked.',
  ]
  const errors = misleading.filter((a) => verify(a)?.confidence === 'reading')
  assert.deepEqual(errors, [])
})

test('source context cannot be cut away by quoting a favorable substring', () => {
  const wrong = [
    'It is false that ' + first,
    'A rumour in the newspapers. ' + first,
    'Fiction. ' + first,
    'It was the sister ship. ' + first,
    'Copies from the same paper. ' + first,
    'The gallery printed the incorrect date. ' + first,
    'The article quoted from a story, ' + first,
    'The words were transcribed. ' + first,
    'A correction follows. ' + first,
    'Reader comments. ' + first,
    first + ' No such grounding took place.',
    first + ' This sentence was a hoax.',
    first + ' But the ship was never there.',
    first + ' It was a different ship entirely.',
  ]
  const errors = wrong.filter((p) => verify(first, schooner, [p])?.confidence === 'reading')
  assert.deepEqual(errors, [])
  assert.equal(verify(first, schooner, [first.replace('20', '21')]), undefined)
  assert.equal(verify(first, schooner, [first.slice(0, 44), first.slice(44)]), undefined)
  assert.equal(verify(first, schooner, ['X' + first]), undefined)
  assert.equal(
    verify(first.slice(0, -1), schooner, [first.replace('.', ' in a fictional story.')])?.confidence,
    'passage',
  )
  assert.equal(verify(first.replace('schooner', 'steamer'), schooner, [first]), undefined)
  assert.equal(verify(first, schooner, null), undefined)
})

test('area is the controlled complement of an incident, never the nearest town', () => {
  const cases = [
    ['off the coast of Nova Scotia', 'region', 'Nova Scotia'],
    ['in the North Atlantic Ocean', 'water', 'North Atlantic'],
    ['off the coast of Ireland', 'country', 'Ireland'],
    ['in the Gulf of Mexico', 'water', 'Gulf of Mexico'],
    ['off the coast of County Cork', 'region', 'County Cork'],
    ['in the North Sea', 'water', 'North Sea'],
    ['on Lake Superior', 'water', 'Lake Superior'],
    ['in the Atlantic Ocean during a storm', 'water', 'Atlantic Ocean'],
  ]
  const ship = { vessel: 'Trade Wind', year: 1914 }
  const sentence = (tail) => 'On 20 February 1914, the SS Trade Wind sank ' + tail + '.'
  for (const [tail, key, value] of cases)
    assert.equal(verify(sentence(tail), ship)?.claims['sinking.' + key], value, tail)
  const wrong = [
    'off the coast of a ship named Ireland',
    'in transit between Nova Scotia and England',
    'in the Pacific or Atlantic Ocean',
    'near a port in France',
    'near the wreck of the Ireland',
    'on her return to Ireland',
    'off the coast of Georgia headed to Spain',
    'on the route to England',
    'in the waters near port of Spain',
    'following the launch of the lifeboat in Norway',
    'during the voyage to Jamaica',
    'off the harbor of New York',
    'within reach of the Irish Sea',
    'in the Atlantic due to damage received in the English Channel',
    'on the way to France',
    'in history books published in Connecticut',
    'bound for England',
    'en route to Canada',
    'and the survivors were landed in Ireland',
    'in fog while going to Iceland',
    'off Victoria Island',
    'near Cuba and the Bahamas',
    'near County Cork and County Kerry',
    'in a storm in Ireland',
    'in sight of land from the United States',
    'off the coast of South Carolina carrying cargo for Oregon',
    'in the Gulf of Maine while bound for France',
    'in waters named after Ireland',
    'in the site of a film made in Alaska',
    'at the rescue center in California',
    'on the starboard side of the Ireland',
    'in the North Atlantic and the survivors were taken to England',
    'near the model of the United States',
    'off the coast of her destination in Mexico',
    'in a photograph taken on Lake Erie',
    'in Mexico City',
    'in the Mississippi Delta',
    'around Ireland and went down near France',
    'in the waters of the United States during a re-enactment',
    'at port near the Gulf of Mexico',
    'off the mouth of the Saint Lawrence River before entering Canada',
    'at the registry office in Scotland',
    'in Canada Bay',
    'in the waters off the Isle of Wight',
    'between County Cork and County Kerry',
    'in the South Pacific on a voyage from Ireland',
    'to the west of County Down',
    'with crew members who lived in Norway',
    'in the West Indies',
    'off the coast of Georgia carrying coal to England',
    'offshore en route to Panama',
    'off the coast of Florida 25 miles east of the harbour',
  ]
  for (const tail of wrong)
    assert.deepEqual(
      Object.keys(verify(sentence(tail), ship)?.claims || {}).filter((x) =>
        /\.(water|region|country)$/.test(x),
      ),
      [],
      tail,
    )
})

test('manually recognized publisher names and aliases require an article path', () => {
  for (const url of [
    'https://www.noaa.gov/guest/post',
    'https://www.archives.gov/feedback/submit',
    'https://www.britannica.com/event/Eastland-disaster/article-feedback',
    'https://www.loc.gov/collections/search',
    'https://www.nps.gov/wordpress/research',
    'https://www.loc.gov/articles/item?page=2',
    'https://nps.gov/',
    'https://www.nps.gov/articles/doc.html#fragment',
    'https://www.nps.gov/community/contributions/story',
    'https://www.nps.gov.evil.example/articles/vessel.htm',
  ]) {
    assert.equal(seriesOf(new URL(url)), null, url)
  }
  assert.equal(
    seriesOf(new URL('https://www.nps.gov/articles/doc.html')),
    seriesOf(new URL('https://nps.gov/history/record')),
  )
})
