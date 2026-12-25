import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { campaignSmoke } from '../ops/campaign-smoke.mjs'
import { environment } from './campaign-kit.js'
import app from '../worker/release.js'
import { origin } from './staging-fixture.js'
test('a preview cannot pass with assets only, a missing library or misdirected citations', async (t) => {
  const { env } = await environment(t)
  const key = { 'x-stage-access': env.STAGE_KEY }
  env.ASSETS.fetch = () =>
    new Response(fs.readFileSync('public/campaign.html'), { headers: { 'content-type': 'text/html' } })
  async function get(path, h = {}, status = 200) {
    const r = await app.fetch(new Request(origin + path, { headers: h }), env)
    assert.equal(r.status, status, path + ' returned ' + r.status)
    assert.match(r.headers.get('cache-control') || '', /no-store/)
    assert.match(r.headers.get('x-robots-tag') || '', /noindex/)
    return r
  }
  await campaignSmoke(get, key)
  const lib = env.DOCUMENT_INDEX
  delete env.DOCUMENT_INDEX
  await assert.rejects(() => campaignSmoke(get, key), /503/)
  env.DOCUMENT_INDEX = lib
  const rewrite = async (...args) => {
    const response = await get(...args)
    if (response.status !== 200 || !args[0].includes('/api/opportunities/')) return response
    const r = await response.json()
    r.opportunity.known.citations.find((c) => c.collection === 'maib').url = 'https://wrong.invalid'
    return Response.json(r)
  }
  await assert.rejects(() => campaignSmoke(rewrite, key), assert.AssertionError)
})
