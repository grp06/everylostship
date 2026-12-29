import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { Duplex } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import test from 'node:test'
import { loadArchive } from '../open/reader/archive.mjs'
import { reader } from '../open/reader/start.mjs'

const sha = (data) => createHash('sha256').update(data).digest('hex')
const slug = 'apapa-1917-9380eecf4005'
const id = sha(JSON.stringify([slug, 'cause', 'torpedo']))
const sample = { id, slug, field: 'cause', value: 'torpedo', status: 'checked', sources: ['list'] }
const source = { slug, key: 'list', url: 'https://www.naval-history.net/WW1LossesBrMS1918.htm',
  locator: 'November 1917 · APAPA · 7832 gross tons', family: 'hmso' }

// These requests also work on hosts where opening a socket is prohibited.
function request(server, url, method = 'GET') {
  const headers = {}
  let status, body
  server.emit('request', { url, method }, {
    setHeader(key, value) { headers[key] = value },
    writeHead(code, extra) { status = code; Object.assign(headers, extra) },
    end(value) { body = value?.toString() ?? '' },
  })
  return { status, body, headers, json: () => JSON.parse(body) }
}

function fixture(t) {
  const dir = mkdtempSync(join(import.meta.dirname, 'reader-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const root = join(dir, 'snapshot')
  mkdirSync(join(root, 'catalog'), { recursive: true })
  const files = new Map()
  function put(path, value, rows) {
    const data = Buffer.from(value)
    writeFileSync(join(root, path), data)
    files.set(path, { path, sha256: sha(data), bytes: data.length, rows })
  }
  function seal() {
    const manifest = { schema: 1, files: [...files.keys()].sort().map((path) => files.get(path)) }
    writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest))
  }
  const index = JSON.parse(readFileSync('public/data/index.json'))
  const header = 'slug,name,year,date,region,type,flag,cause,status,source,source_url,list_url,attribution,license,license_url'
  const quote = (value) => '"' + value.replaceAll('"', '""') + '"'
  function csv(f, body) {
    const data = gzipSync(header + '\r\n' + body)
    Object.assign(f, { rows: body ? 1 : 0, bytes: data.length, sha256: sha(data) })
    put('catalog/' + f.id + '.csv.gz', data, f.rows)
    put('catalog/index.json', JSON.stringify(index))
  }
  for (const f of index.files) {
    csv(f, f.id === 'ukho' ? [slug, 'Ápapa, "Star"\r\n<script>', '1917', '1917-11-28', 'North Atlantic',
      'liner', 'GB', '', '', f.name, f.source, '', 'Adapted by Every Lost Ship. ' + f.attribution, f.license,
      f.licenseUrl].map(quote).join(',') : '')
  }
  put('catalog/README.txt', 'Test edition <img src=x>')
  put('claims.jsonl', JSON.stringify(sample) + '\n', 1)
  put('sources.jsonl', JSON.stringify(source) + '\n', 1)
  put('notes.jsonl', '', 0)
  put('discoveries.jsonl', '', 0)
  seal()
  return { dir, root, files, put, seal, csv, index }
}

test('checkout loads all public sources, groups readings, paginates and links editorial evidence', async () => {
  const data = await loadArchive()
  const server = reader(data)
  const get = (url) => request(server, url)
  const info = get('/api').json()
  assert.equal(info.records, data.rows)
  assert.ok(info.records > 260000 && info.ships < info.records)
  assert.equal(info.sources.length, 7)
  assert.equal(info.claims, 0)
  assert.match(get('/').body, /Ship register/)
  const first = get('/api/ships?year=1912').json()
  const second = get('/api/ships?year=1912&page=2').json()
  assert.equal(first.items.length, first.pageSize)
  assert.ok(second.items.length && second.items.every((s) => s.year === '1912'))
  assert.equal(new Set([...first.items, ...second.items].map((s) => s.slug)).size, first.items.length + second.items.length)
  for (const spelling of ['St', 'St.', 'Saint']) {
    const results = get('/api/ships?q=' + spelling + '+Mirren&year=1917').json()
    assert.ok(results.items.some(item => item.slug === 'saint-mirren-1917-c21655170585'))
  }
  const ship = get('/api/ships?q=RMS+Titanic&region=North+Atlantic&source=ukho&year=1912').json().items[0]
  assert.equal(ship.slug, 'rms-titanic-1912')
  assert.ok(get('/api/ships/' + ship.slug).json().records.length >= 2)
  assert.match(get('/ships/' + ship.slug).body, /Open Government Licence/)
  const note = get('/api/notes?q=Coruna').json().items[0]
  assert.match(get('/notes/' + note.slug).body, /salvage survey/)
  const found = get('/api/questions').json().items.find((d) => d.name === 'Heathfield')
  assert.match(get('/questions/' + found.slug).body, /19 September 1887/)
  assert.match(get('/ships/' + found.slug).body, /When did Heathfield launch/)
  assert.match(get('/evidence').body, /Heathfield/)
  for (const path of ['/ships', '/sources', '/questions', '/notes', '/atlas.css', '/ship.svg']) {
    assert.equal(get(path).status, 200)
    assert.equal(request(server, path, 'HEAD').body, '')
  }
  for (const path of ['/api/ships?year=no', '/api/ships?page=0', '/api/ships?source=bad', '/api/evidence?status=bad']) {
    assert.equal(get(path).status, 400)
    assert.ok(get(path).json().error)
  }
  assert.equal(get('/api/ships/missing').status, 404)
  assert.equal(get('/../../package.json').status, 404)
  assert.equal(request(server, '/', 'POST').status, 405)
  const html = get('/?q=%22%3E%3Cscript%3E')
  assert.doesNotMatch(html.body, /<script>/)
  assert.match(html.headers['Content-Security-Policy'], /default-src 'none'/)
})

test('standalone copy uses snapshot only, reads quoted multiline UTF-8 CSV and exposes linked claims safely', async (t) => {
  const { dir, root } = fixture(t)
  const standalone = join(dir, 'isolated', 'reader')
  cpSync('open/reader', standalone, { recursive: true })
  const { loadArchive } = await import(pathToFileURL(join(standalone, 'archive.mjs')))
  const { reader } = await import(pathToFileURL(join(standalone, 'start.mjs')))
  const server = reader(await loadArchive(root))
  const get = (url) => request(server, url)
  assert.equal(get('/api').json().records, 1)
  assert.equal(get('/api/notes').json().items.length, 0)
  assert.equal(get('/api/questions').json().items.length, 0)
  assert.equal(get('/api/ships?q=apapa').json().items[0].name, 'Ápapa, "Star"\r\n<script>')
  assert.equal(get('/api/ships?q=titanic').json().total, 0)
  assert.equal(get('/api/evidence?status=disputed').json().total, 0)
  assert.deepEqual(get('/api/evidence/' + id).json(), { claim: sample, citations: [source] })
  assert.deepEqual(get('/api/ships/' + slug).json().evidence[0].claim, sample)
  assert.match(get('/ships/' + slug).body, /&lt;script&gt;/)
  assert.match(get('/evidence/' + id).body, /7832 gross tons/)
  assert.match(get('/sources').body, /&lt;img src=x&gt;/)
  assert.doesNotMatch(get('/evidence').body, /<script>/)
})

test('rejects tampering, unlisted files, unsafe paths and malformed or unlinked data before serving', async (t) => {
  const { root, put, seal, files, csv, index } = fixture(t)
  const bad = (pattern) => assert.rejects(loadArchive(root), pattern)
  const guide = join(root, 'catalog/README.txt')
  const original = readFileSync(guide)
  writeFileSync(guide, Buffer.alloc(original.length))
  await bad(/SHA-256/)
  writeFileSync(guide, original)
  writeFileSync(join(root, 'notes.jsonl'), '!')
  await bad(/manifest/)
  put('notes.jsonl', '')
  seal()
  writeFileSync(join(root, 'extra'), '')
  await bad(/file count/)
  rmSync(join(root, 'extra'))
  symlinkSync('notes.jsonl', join(root, 'link'))
  await bad(/file type/)
  rmSync(join(root, 'link'))
  files.get('notes.jsonl').path = '../notes.jsonl'
  seal()
  await bad(/manifest entry/)
  put('notes.jsonl', '')
  for (const change of [{ hidden: 'unexpected' }, { sources: ['list', 'check'] }, { status: 'pending' },
    { value: 'other' }, { id: 'bad' }, { id: 'a'.repeat(64) }, { status: 'corroborated' }, { slug: 'absent' }, { sources: [] }]) {
    put('claims.jsonl', JSON.stringify({ ...sample, ...change }))
    seal()
    await bad(/claim/)
  }
  put('claims.jsonl', JSON.stringify(sample))
  put('sources.jsonl', JSON.stringify({ ...source, url: 'javascript:alert(1)' }))
  seal()
  await bad(/source/)
  put('sources.jsonl', '')
  seal()
  await bad(/missing claim source/)
  put('claims.jsonl', '')
  csv(index.files[0], '"unterminated')
  seal()
  await bad(/CSV quote/)
})

test('Node HTTP parser serves evidence end to end without opening a socket', async (t) => {
  const { root } = fixture(t)
  const server = reader(await loadArchive(root))
  const parts = []
  const socket = new Duplex({
    read() {},
    write(chunk, encoding, done) { parts.push(chunk); done() },
  })
  server.emit('connection', socket)
  socket.push('GET /evidence/' + id + ' HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n')
  socket.push(null)
  await once(socket, 'finish')
  const response = Buffer.concat(parts).toString()
  assert.match(response, /^HTTP\/1\.1 200 OK/)
  assert.match(response, /Content-Type: text\/html; charset=utf-8/i)
  assert.match(response, /7832 gross tons/)
})

test('CLI listens on loopback and serves the isolated snapshot', async (t) => {
  const { root } = fixture(t)
  const child = spawn(process.execPath, ['open/reader/start.mjs', root, '--port', '0'])
  t.after(() => child.kill())
  let errors = ''
  child.stderr.on('data', (chunk) => { errors += chunk })
  const output = await Promise.race([once(child.stdout, 'data').then(([line]) => line.toString()),
    once(child, 'close').then(() => '')])
  if (!output && /listen (EPERM|EACCES)/.test(errors)) return t.skip('Loopback sockets unavailable')
  assert.match(output, /http:\/\/127\.0\.0\.1:\d+/, errors)
  const origin = output.match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  assert.equal((await (await fetch(origin + '/api')).json()).claims, 1)
})
