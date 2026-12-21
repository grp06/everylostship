import worker from '../worker/index.js'
import { documents } from './coast-flow.js'
if (process.env.RESEARCH_FILE !== ':memory:' || !process.env.TEST_PUBLIC || process.env.PORT !== '48473')
  throw Error('Expected temporary UI test database')
globalThis.fetch = async (input) => {
  const url = input.url || String(input)
  if (url === 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [JSON.parse(process.env.TEST_PUBLIC)] })
  if (documents.has(url)) return new Response(documents.get(url))
  throw Error('Unexpected upstream request')
}
// Exercise opt-in and opt-out with an in-memory database. The fetch stub above
// blocks all provider traffic, including requests using this placeholder.
const dispatch = worker.fetch.bind(worker)
worker.fetch = (req, env) =>
  dispatch(req, { ...env, PARALLEL_API_KEY: 'fixture', PARALLEL_DAILY_LIMIT: 5 })
