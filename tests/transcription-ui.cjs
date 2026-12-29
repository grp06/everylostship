// Local UI against a disposable Worker. A supplied PDF stays inside Chromium.
// LIVE=1 runs only public reads and the anonymous sign-in gate.
const assert = require('node:assert/strict')
const {chromium} = require('playwright-core')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {resolve} = require('node:path')

async function run() {
  const {fixture,request,seed}=await import('./staging-fixture.js')
  const {default:worker}=await import('../worker/index.js')
  const live=process.env.LIVE==='1'
  const shots=process.env.TRANSCRIPTION_SHOTS
  let browser,server
  try {
    if(!live){
      server=spawn(process.execPath,['tests/local.js'],{env:{...process.env,PORT:'49947',RESEARCH_FILE:':memory:'},stdio:['ignore','pipe','inherit']})
      await once(server.stdout,'data',{signal:AbortSignal.timeout(15000)})
    }
    browser=await chromium.launch({executablePath:process.env.TEST_BROWSER})
    for(const width of [390,1360]){
      const base=live?'https://'+(width===390?'www.':'')+'everylostship.com':'http://localhost:49947'
      const page=await browser.newPage({viewport:{width,height:width===390?844:920}})
      const errors=[], uploads=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',r=>{
        if(!r.url().startsWith(base+'/')||r.method()!=='GET'&&!r.url().endsWith('/mine'))uploads.push(r.url())
      })
      page.on('response',r=>{if(r.status()>=400&&!(r.status()===401&&r.url().endsWith('/mine')))errors.push(r.url())})
      const shot=async name=>{
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
        if(shots) await page.screenshot({path:resolve(shots,name+'-'+width+'.png')})
      }
      await page.goto(base+'/transcribe',{waitUntil:'networkidle'})
      await page.waitForSelector('#browser')
      assert.equal(await page.locator('#scan option').count(),100)
      assert.match(await page.innerText('#tally'),/200/)
      await shot('desk')
      await page.click('#start')
      await page.waitForSelector('#signin')
      await page.click('#cancel')
      await page.fill('#query','zzzz-no-vessel')
      assert(await page.isHidden('#sheet'))
      await page.click('#clear')
      await page.click('#next')
      await page.click('#prev')
      await page.selectOption('#kind','conflict')
      assert.match(await page.innerText('#matches'), /6 rows/)
      await page.click('#clear')
      await page.fill('#query','amcott')
      assert.equal(await page.locator('#rows tr').count(),2)
      await page.locator('#pilot').scrollIntoViewIfNeeded()
      await shot('search')
      await page.locator('#rows button').first().click()
      const link = await page.locator('#citation').getAttribute('href')
      assert.match(link,/^#reading-[a-f0-9]{64}$/)
      await page.click('#close')
      await page.goto(base+'/transcribe'+link)
      await page.waitForSelector('#viewer[open]')
      assert.match(await page.innerText('#caption'),/Amcott/)
      await page.setInputFiles('#file',{name:'wrong.pdf',mimeType:'application/pdf',buffer:Buffer.from('wrong')})
      await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('doesn’t match'))
      if(process.env.TRANSCRIPTION_PDF){
        await page.setInputFiles('#file',process.env.TRANSCRIPTION_PDF)
        await page.waitForSelector('#image canvas')
        await page.click('#heading')
        assert.match(await page.innerText('#heading'), /Back to vessel/)
        await page.click('#heading')
        await shot('highlight')
      }
      await page.click('#close')
      assert.deepEqual(uploads,[])
      if(!live){
        const env=fixture(),user=await seed(env,1)
        await page.route('**/api/transcription/**',async route=>{
          const r=route.request(), path=new URL(r.url()).pathname
          const response=await worker.fetch(request(path,user,r.postDataJSON()),env)
          await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
        })
        await page.reload({waitUntil:'networkidle'})
        await page.click('#start')
        await page.check('#optin')
        await page.click('#confirm')
        await page.waitForSelector('#copy')
        assert(!await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,location.href]).includes('els_t_')))
        await page.reload()
        await page.waitForSelector('#recovery')
        assert(await page.isHidden('#copy'))
        page.once('dialog',d=>d.accept())
        await page.click('#release')
        await page.waitForFunction(()=>document.querySelector('#entries').textContent.includes('Withdrawn'))
        assert.equal(env.DB.db.prepare('SELECT count(*) n FROM transcription_runs WHERE proof IS NOT NULL').get().n,0)
        env.DB.db.close()
        env.CATALOG.db.close()
      }
      assert.deepEqual(errors,[])
      console.log('PASS',width,live?'production':'local', 'search, sign-in, privacy, PDF checks',live?'':'and reservation recovery')
      await page.close()
    }
  } finally { await browser?.close();server?.kill() }
}
run().catch(e=>{ console.error(e);process.exitCode=1 })
