'use strict'
const get = (id) => document.getElementById(id)
const near = get('near'),
  town = get('town'),
  matches = get('matches')
let timer,
  request = 0,
  controller
function reset() {
  request++
  clearTimeout(timer)
  controller?.abort()
  matches.replaceChildren()
  get('locate').disabled = false
}
for (const button of document.querySelectorAll('[data-near]'))
  button.onclick = () => {
    near.showModal()
    town.focus()
  }
near.onclose = () => {
  reset()
  town.value = ''
}
function url(lat, lon, precision = 6) {
  return (
    '/discover/area?' +
    new URLSearchParams({ lat: +lat.toFixed(precision), lon: +lon.toFixed(precision), radiusKm: 25 })
  )
}
town.oninput = () => {
  reset()
  const q = town.value.trim()
  if (q.length < 2) return
  const id = request
  matches.textContent = 'Searching…'
  timer = setTimeout(async () => {
    try {
      controller = new AbortController()
      const r = await fetch('/api/atlas/places?q=' + encodeURIComponent(q), { signal: controller.signal })
      if (!r.ok) throw Error()
      const { places } = await r.json()
      if (request !== id) return
      matches.replaceChildren()
      for (const p of places.filter((p) => Math.abs(p.lat) <= 85)) {
        const a = document.createElement('a')
        a.href = url(p.lat, p.lon)
        a.textContent = [p.name, p.admin, p.country].filter(Boolean).join(', ')
        matches.append(a)
      }
      if (!matches.children.length) matches.textContent = 'No matches. Try a nearby town or sea.'
    } catch (e) {
      if (id === request) matches.textContent = 'Could not find that place. Try a different name.'
    }
  }, 230)
}
town.onkeydown = (e) => {
  if (e.key === 'Enter') matches.querySelector('a')?.click()
}
get('locate').onclick = () => {
  reset()
  const id = request
  get('locate').disabled = true
  const fail = () => {
    if (id !== request) return
    matches.textContent = 'Location unavailable. Search by town or sea instead.'
    get('locate').disabled = false
    town.focus()
  }
  if (!navigator.geolocation) return fail()
  matches.textContent = 'Finding your area…'
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (id !== request) return
      if (Math.abs(coords.latitude) > 85) return fail()
      location.assign(url(coords.latitude, coords.longitude, 1))
    },
    fail,
    { timeout: 10000 },
  )
}
const button = get('share')
if (button)
  button.onclick = async () => {
    const url = document.querySelector('link[rel="canonical"]').href
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url })
        return
      } catch (e) {
        if (e.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      get('toast').textContent = 'Link copied'
      setTimeout(() => (get('toast').textContent = ''), 2600)
    } catch {
      const field = get('copy').querySelector('input')
      field.value = url
      get('copy').showModal()
      field.select()
    }
  }
