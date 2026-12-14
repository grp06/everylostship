// Case links are leads. The slugs retain their original catalog citations.
// No identity, date or position is inferred from these links.
export const connections = {
  'loss-19760712': ['sleipner-undated-303211e421f8'],
  'loss-19831121': ['dai-lung-1983-ec1a03753439'],
  riviera: ['riviera-sky-1986-f213c63efcbc'],
  ryojun: ['ryojun-maru-undated-391bea2cb6e8'],
  hebe: [
    'hebe-1916-1db7af3dc926',
    'hebe-1916-40f35e3d2437',
    'khartoum-1916-7a7e6a8a4f77',
    'khartoum-possibly-1916-a9712f539e68',
  ],
  queen: ['queen-of-the-north-1917-541e71a85d32', 'queen-of-the-north-1917-86f667dd530e'],
  somme: ['la-somme-1918-4cf17392d7f2', 'la-somme-probably-1918-0506aeb62451'],
}

export const slugsForCase = (id) => (Object.hasOwn(connections, id) ? connections[id] : [])
export const casesForSlug = (slug) => Object.keys(connections).filter((id) => connections[id].includes(slug))

// Search phrases from the original briefs and open claims in cases.js.
// An alternate spelling or a named ship in a dispute is a way into a case,
// not evidence that a proposed identification is right.
export const caseAliases = {
  ryojun: ['Riojun Maru', 'Port Hunter'],
  lorikeet: ['Calico', 'MSC(O)-49'],
  riviera: ['Oceanic First', 'Luigi Grimaldi'],
  hebe: ['Hébé', 'Khartoum', 'Harriet'],
  coquet: ['Walborg Potter'],
}
