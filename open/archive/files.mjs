import { createHash } from 'node:crypto'
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync,
} from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

export const sha256 = data => createHash('sha256').update(data).digest('hex')

export function check(ok, message) {
  if (!ok) throw new Error(message)
}

export function exact(object, keys) {
  return object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key))
}

export function read(file, limit = 16 * 1024 * 1024) {
  const stat = lstatSync(file)
  check(stat.isFile() && stat.size <= limit, 'Expected a bounded regular file')
  return readFileSync(file)
}

export function json(bytes, label) {
  try {
    const source = typeof bytes === 'string' ? bytes : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    // JSON.parse keeps the last duplicate. Count object members on both
    // sides of parsing so even differently escaped duplicate keys fail.
    let members = 0
    const result = JSON.parse(source, function (key, value) {
      if (value && typeof value === 'object' && !Array.isArray(value)) members += Object.keys(value).length
      return value
    })
    for (const token of source.matchAll(/"(?:[^"\\]|\\.)*"|:/g))
      if (token[0] === ':') members--
    check(members === 0, 'Duplicate JSON key')
    return result
  } catch {
    // Never echo an untrusted feed fragment in a build log.
    throw new Error('Invalid JSON in ' + label)
  }
}

// Publish a complete directory. Never mix a release with old files or remove
// a previous snapshot when validation fails.
export async function output(path, write, input) {
  const dest = resolve(path)
  if (input) {
    let parent = dest
    while (!existsSync(parent)) parent = dirname(parent)
    const target = resolve(realpathSync(parent), relative(parent, dest))
    const rel = relative(realpathSync(input), target)
    check(rel === '..' || rel.startsWith('..' + sep), 'Output must be outside the snapshot')
  }
  if (existsSync(dest))
    check(lstatSync(dest).isDirectory() && !readdirSync(dest).length, 'Choose a new or empty output directory')
  mkdirSync(dirname(dest), { recursive: true })
  const stage = mkdtempSync(join(dirname(dest), '.archive-'))
  try {
    const result = await write(stage)
    renameSync(stage, dest)
    return result
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
