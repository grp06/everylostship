import {spawn} from 'node:child_process'
import {mkdtemp, rm, readFile, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {brief} from './brief.mjs'

export const hash = data=>createHash('sha256').update(data).digest('hex')
export async function readScan(path, year, page, pass, model, limit=100) {
  const dir=await mkdtemp(join(tmpdir(),'casualty-'))
  try {
    const image=await readFile(path)
    await writeFile(join(dir,'page.jpg'),image,{mode:0o600})
    const input=brief(year,page,pass,limit)
    const started=Date.now()
    const args=['--no-daemon','exec','--ignore-user-config','--ephemeral','--skip-git-repo-check',
      '-s','read-only','-c','model_reasoning_effort="high"','-c','service_tier="priority"',
      '-c','features.multi_agent=false','-c','features.shell_tool=false','-c','web_search="disabled"',
      ...(model?['-m',model]:[]),'-i','page.jpg','-o','reading','-']
    let log=''
    await new Promise((resolve,reject)=>{
      const cli=spawn('codex',args,{cwd:dir,stdio:['pipe','ignore','pipe'],timeout:240000})
      cli.stderr.on('data',chunk=>{log=(log+chunk).slice(-18000)})
      cli.on('error',reject)
      cli.on('close',code=>code===0?resolve():reject(Error(/usage limit|rate.limit|quota|429 Too Many/i.test(log)?'Service limit':'CLI failed '+code)))
      cli.stdin.on('error',reject)
      cli.stdin.end(input)
    })
    const answer=JSON.parse((await readFile(join(dir,'reading'),'utf8')).trim().replace(/^```(?:json)?\s*|\s*```$/g,''))
    if (!Array.isArray(answer?.rows) || answer.rows.length>limit) throw Error('Invalid response')
    return {year,page,pass,started,elapsedMs:Date.now()-started,scan:hash(image),prompt:hash(input),
      tokens:Number(log.match(/tokens used\s*([0-9,]+)/i)?.[1].replaceAll(',',''))||null,rows:answer.rows,gap:answer.gap}
  } finally {await rm(dir,{force:true,recursive:true})}
}
