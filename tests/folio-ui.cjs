// Offline Chromium exercise. Optional private fixtures stay outside the tree.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs/promises')

async function run() {
  const port = 49337
  const base = 'http://127.0.0.1:' + port
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { ...process.env, PORT: String(port), RESEARCH_FILE: ':memory:' },
    stdio: ['ignore','pipe','inherit'],
  })
  let browser
  try {
    await once(server.stdout,'data',{signal:AbortSignal.timeout(15000)})
    browser=await chromium.launch({executablePath:process.env.TEST_BROWSER})
    for (const width of [390,1360]) {
      const page=await browser.newPage({viewport:{width,height:850}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('response',r=>{ if (r.status()>=400) errors.push(r.url()) })
      const outgoing=[]
      page.on('request',r=>{ if (!r.url().startsWith(base+'/') || r.method()!=='GET') outgoing.push(r.url()) })
      await page.goto(base+'/folio',{waitUntil:'networkidle'})
      await page.fill('#vessel','sebago')
      assert.equal(await page.locator('#source tbody tr').count(),1)
      await page.click('#source td summary')
      await page.waitForSelector('.plan i')
      await page.fill('#vessel','zzz-nothing')
      await page.waitForSelector('#empty')
      await page.click('#clear')
      await page.click('#returns summary')
      await page.waitForFunction(()=>document.querySelector('#edition').length===111)
      await page.selectOption('#edition','1890')
      await page.fill('#leaf','21')
      const file = (name,text) => ({name,mimeType:'text/plain',buffer:Buffer.from(text)})
      const read = async input=>{
        await page.setInputFiles('#packet',input)
        await page.waitForFunction(()=>!document.querySelector('#open').disabled)
      }
      await read(file('notes.txt','The steamer Aurora sank off Cork on 7 May 1890.'))
      assert.match(await page.innerText('#readings'),/1890-05-07/)
      await page.fill('#find','Cork')
      await page.waitForSelector('#words .marked')
      await page.locator('#readings input').first().check()
      const download=page.waitForEvent('download')
      await page.click('#save')
      const selected=JSON.parse(await fs.readFile(await (await download).path(),'utf8'))
      assert.equal(selected.proposals.length,1)
      const send = obj=>page.setInputFiles('#agent',file('pass.json',JSON.stringify(obj)))
      await send({...selected,sha256:'0'.repeat(64)})
      await page.waitForSelector('#error:not(:empty)')
      assert.match(await page.textContent('#error'),/SHA-256/)
      await send(selected)
      await page.waitForSelector('#message:not(:empty)')
      await read(file('invalid.json','{}'))
      assert.match(await page.textContent('#error'),/packet/)
      assert.match(await page.innerText('#readings'),/Aurora/)
      await read(file('notes.txt','<script>alert(1)</script>'))
      assert.equal(await page.locator('#words script').count(),0)
      assert.equal(await page.locator('#readings article').count(),0)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
      assert.deepEqual(outgoing,[])
      await page.click('#browse')
      await page.click('#assignment button')
      await page.waitForURL(base+'/donate?target=folio/1890/21')
      await page.waitForFunction(()=>document.querySelector('#prompt').textContent.includes('/research/folio/1890/21'))
      assert.deepEqual(errors,[])
      console.log('PASS',width,'collection, edition preview, local search, file isolation, export and re-import')
      await page.close()
    }
  } finally {
    await browser?.close()
    server.kill()
  }
}
run().catch(error=>{console.error(error); process.exitCode=1})
