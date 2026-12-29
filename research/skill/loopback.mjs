// Loaded only in trial CLI subprocesses. All requests go to the parent’s
// disposable Worker. Never follow a redirect, even to the production origin.
import assert from 'node:assert/strict'

const { TEST_PORT, TEST_TIME } = process.env
assert(/^\d+$/.test(TEST_PORT) && Number(TEST_TIME) > 0)
Date.now = () => Number(TEST_TIME)
const network = globalThis.fetch
globalThis.fetch = (input, init) => {
  const url = new URL(input)
  assert.equal(url.origin, 'https://everylostship.com')
  assert(!url.username && !url.password)
  return network('http://127.0.0.1:' + TEST_PORT + url.pathname + url.search, { ...init, redirect: 'error' })
}
