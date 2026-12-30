import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { withAtlas } from '../research/coastal/local.mjs'
import { incidentAccount, coastalDiscovery } from '../worker/coastal.js'
import { townLeads } from '../worker/coastal-mentions.js'
import { distance } from '../worker/geometry.js'
import accounts from '../worker/coastal-accounts.json' with { type: 'json' }
import references from '../worker/coastal-notices.json' with { type: 'json' }
import returns from '../worker/coastal-returns.json' with { type: 'json' }
import empty from '../research/coastal/empty.json' with { type: 'json' }

const scope = ({ lat, lon, radiusKm }) => new URLSearchParams({ lat, lon, radiusKm })
const https = (url) => {
  const parsed = new URL(url)
  assert.equal(parsed.protocol, 'https:')
  assert.equal(parsed.username + parsed.password, '')
  assert.equal(parsed.hostname === 'localhost', false)
  assert.doesNotMatch(url, /\s/)
}

test('published accounts are attributable, distinct and sorted by reference locality', () => {
  const urls = new Set()
  for (const [i, [lat, lon, r]] of accounts.entries()) {
    assert.ok(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
    if (i) assert.ok(accounts[i - 1][0] <= lat)
    assert.deepEqual(Object.keys(r).sort(), [
      'date', 'kind', 'label', 'locator', 'place', 'publisher', 'ship', 'summary', 'title', 'url',
    ])
    for (const text of Object.values(r)) {
      assert.equal(typeof text, 'string')
      assert.ok(text.trim().length > 0)
      assert.doesNotMatch(text, /\p{Cc}|\uFFFD/u)
    }
    assert.match(r.kind, /^(incident|group|distress|breakdown|rescue|disappearance|archaeology|undated|possible)$/)
    https(r.url)
    assert.ok(!urls.has(r.url), r.url)
    urls.add(r.url)
    const response = incidentAccount({ lat, lon, radiusKm: 1 })
    assert.deepEqual(response, r)
  }
})

test('match only a source locality inside the active scope, using great-circle distance', () => {
  const [lat, lon, r] = accounts.find(([, , item]) => item.publisher.includes('Trove'))
  const offset = { lat: lat + 0.04, lon, radiusKm: 5 }
  assert.equal(incidentAccount(offset), r)
  assert.equal(incidentAccount({ ...offset, radiusKm: 4 }), undefined)
  const row = coastalDiscovery({ towns: [] }, undefined, undefined, offset)
  assert.equal(row.account, r)
  assert.equal(coastalDiscovery({}, { slug: 'a-report' }, undefined, offset).account, undefined)
  assert.equal(coastalDiscovery({ towns: [{ name: r.place }] }).account, undefined)
  assert.equal(incidentAccount({ lat: 0, lon: 0, radiusKm: 250 }), undefined)
  assert.equal('km' in r || 'lat' in r || 'lon' in r || 'slug' in r, false)
  const rad = Math.PI / 180
  for (const [x, y] of accounts) {
    const q = { lat: x + 0.05, lon: y + 0.01, radiusKm: 25 }
    const d = (v) => distance(q.lat * rad, v[0] * rad, (q.lon - v[1]) * rad)
    assert.deepEqual(incidentAccount(q), accounts.filter((v) => d(v) <= q.radiusKm).sort((a, b) => d(a) - d(b))[0]?.[2])
  }
})

test('a regional shore document only appears for the exact named town and never supplies an incident', () => {
  const town = { id: 'gn-53157', name: 'Qandala', country: 'SO' }
  const scope = { lat: 11.472, lon: 49.8728, radiusKm: 25 }
  const search = (t) => coastalDiscovery({ towns: [t] }, undefined, undefined, scope)
  const result = search(town)
  assert.equal(result.account, undefined)
  assert.equal(result.navigation[0].kind, 'shore')
  assert.equal(result.navigation[0].name, town.name)
  assert.match(result.navigation[0].url, /uniroma3\.it\/handle\//)
  for (const changed of [{ id: 'unknown' }, { name: 'Namesake' }, { country: 'GL' }])
    assert.ok(!search({ ...town, ...changed }).navigation.some((r) => r.kind === 'shore'))
})

test('shipping issues and returns attach only to matching vessel leads with separate dates and print locators', () => {
  const ids = new Map(Object.entries(townLeads).map(([id, entry]) => [entry.slug, { id, ...entry }]))
  const cited = new Set()
  for (const slug of [...Object.keys(references), ...Object.keys(returns)]) {
    const row = ids.get(slug)
    assert.ok(row, slug)
    assert.ok(!cited.has(slug))
    cited.add(slug)
    const town = { id: row.id, name: row.town, country: row.country }
    const r = coastalDiscovery({ towns: [town] }).regional.find((item) => item.slug === slug)
    assert.ok(r, slug)
    assert.equal(r.slug, slug)
    assert.ok(!(r.notice && r.loss), slug)
    assert.equal(r.role, row.role)
    if (references[slug]) {
      const [issue, id, series] = references[slug]
      assert.equal(r.notice.label, issue)
      const published = Date.parse(issue.split(' · ')[1] + ' UTC')
      const days = (published - Date.parse(row.date)) / 86400000
      assert.ok(days >= 0 && days <= 366)
      if (!id) {
        assert.deepEqual(r.notice, { label: issue })
        assert.match(issue, / · no\. \d+ .*“.+”$/)
        continue
      }
      https(r.notice.url)
      if (typeof series === 'number') {
        assert.match(id, /^[a-z]+\.\d+$/)
        assert.ok(Number.isSafeInteger(series) && series > 0)
        assert.equal(new URL(r.notice.url).searchParams.get('seq'), String(series))
      } else {
        assert.match(id, /^[A-Z]{2}\d+$/)
        assert.ok(['TTDA', 'BNCN'].includes(series))
        assert.equal(new URL(r.notice.url).search, '')
      }
    } else {
      const [year, page, leaf, original] = returns[slug]
      assert.equal(r.role, 'account')
      assert.ok([year, page, leaf].every((x) => Number.isSafeInteger(x) && x > 0))
      assert.equal(r.loss.date, original)
      assert.ok(r.loss.detail.includes(returns[slug][4]))
      assert.doesNotMatch(r.loss.detail, /Invalid Date/)
      assert.equal(r.loss.url.split('/').at(-1), year + '.pdf#page=' + leaf)
      assert.ok(r.loss.label.includes('p. ' + page))
      https(r.loss.url)
    }
  }
  assert.ok(!townLeads['gn-3374166'], 'Two islands in Cabo Verde have a Tarrafal')
})

test('the original 100 circles never gain cells or reports, even with an independent newspaper account', {
  skip: !['World.sqlite', 'Atlas.sqlite', 'edition.sqlite'].every(existsSync),
}, () => withAtlas(async (call) => {
  const found = new Set()
  const kinds = new Map()
  for (const point of empty) {
    const area = await call('/api/atlas?' + scope(point))
    const { account, mapped } = area.discovery.coastal
    assert.equal(area.totalRecords, 0, point.name)
    assert.equal(mapped, undefined)
    if (account) {
      found.add(account.url)
      kinds.set(account.kind, (kinds.get(account.kind) || 0) + 1)
    }
  }
  assert.ok(found.size >= 86, 'Review any source removals and rerun the account benchmark.')
  assert.ok((kinds.get('incident') || 0) + (kinds.get('group') || 0) >= 73)
  const sample = empty.find((p) => p.name === 'Wellington Point, AU')
  const url = '/api/atlas?' + scope(sample)
  const account = (await call(url)).discovery.coastal.account
  assert.equal(account.ship, 'Pearl')
  assert.match(account.url, /trove\.nla\.gov\.au/)
  assert.equal((await call(url.replace('radiusKm=25', 'radiusKm=5'))).discovery.coastal.account, undefined)
  for (const filter of ['&from=1850', '&after=1', '&source=wiki']) {
    assert.equal((await call(url + filter)).discovery.coastal, undefined)
  }
}))
