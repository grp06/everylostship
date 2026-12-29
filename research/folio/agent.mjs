// One isolated, tool-free CLI process per image. Never upload a document
// without the right to send it to the selected provider.
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { prompt } from './prompt.mjs'

export async function readPage(image, page, year, pass, model, register) {
  const dir = await mkdtemp(join(tmpdir(), 'folio-'))
  try {
    const path = join(dir, 'scan.jpg')
    const out = join(dir, 'answer')
    await writeFile(path, image, { mode: 0o600 })
    const args = ['--no-daemon','exec','--ignore-user-config','--ephemeral','--skip-git-repo-check',
      '-s','read-only','-c','model_reasoning_effort="high"','-c','service_tier="priority"',
      '-c','features.multi_agent=false','-c','features.shell_tool=false','-c','web_search="disabled"',
      ...(model ? ['-m', model] : []), '-i', path, '-o', out, '-']
    const input = prompt(page, year, pass, register)
    await new Promise((resolve, reject) => {
      const child = spawn('codex', args, { cwd: dir, stdio: ['pipe','ignore','ignore'], timeout: 300000 })
      child.on('error', reject)
      child.stdin.on('error', reject)
      child.on('close', code => code === 0 ? resolve() : reject(Error('Reader process failed or timed out')))
      child.stdin.end(input)
    })
    const raw = (await readFile(out, 'utf8')).trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
    const answer = JSON.parse(raw)
    if (!Array.isArray(answer?.rows) || answer.rows.length > 80) throw Error('Invalid reading')
    const hash = data => createHash('sha256').update(data).digest('hex')
    return { page, pass, imageDigest: hash(image), promptDigest: hash(input), rows: answer.rows, gaps: answer.gaps }
  } finally {
    await rm(dir, { recursive:true, force:true })
  }
}
