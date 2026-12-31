// GeoNames town centers from the atlas. The circle is a research area, never a wreck position.
export const searches = [
  {
    id: 'place/gn-2144157/wreck',
    lat: -27.48333, lon: 153.25, place: 'Wellington Point', water: 'Coral Sea',
    region: 'Queensland, Australia',
    question: 'Which ship sank near Wellington Point?',
    context: 'We have no mapped wrecks within 25 km. Search Australian newspapers for a ship’s name and the date it sank.',
  },
  {
    id: 'place/gn-4588682/wreck',
    lat: 33.551, lon: -79.04143, place: 'Murrells Inlet', water: 'Atlantic Ocean',
    region: 'South Carolina, United States',
    question: 'Was a ship lost at Murrells Inlet?',
    context: 'Look for a ship that wrecked while crossing the inlet. Can a local account identify the vessel and the date?',
  },
  {
    id: 'place/gn-2208330/wreck',
    lat: -37.95855, lon: 176.98545, place: 'Whakatāne', water: 'Bay of Plenty', labelAbove: true,
    region: 'Bay of Plenty, New Zealand',
    question: 'Which ships wrecked off Whakatāne?',
    context: 'Search local shipping news for a loss near the river mouth. Can you find a dated account that names the ship?',
  },
  {
    id: 'place/gn-8347938/wreck',
    lat: -34.55185, lon: 150.85831, place: 'Warilla', water: 'Tasman Sea',
    region: 'New South Wales, Australia',
    question: 'Did a ship break up near Warilla?',
    context: 'Check old coastal reports for a ship lost off Warilla Beach. What was its name, and when did it wreck?',
  },
]

export function nextCoast(id) {
  const current = searches.findIndex(item => item.id === id)
  return '/donate?target=' + searches[(current + 1) % searches.length].id
}
