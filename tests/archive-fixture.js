// Serve synthetic encrypted archive shards in both API and browser tests.
export async function attachArchive(env) {
  const { createCipheriv, randomBytes } = await import('node:crypto')
  const { gzipSync } = await import('node:zlib')
  const { digest } = await import('../worker/index.js')
  const code = await digest('WINTER FINCH')
  const alternate = await digest('AUTUMN ROBIN')
  const key = randomBytes(32)
  env.ARCHIVE_KEY = key.toString('base64')
  env.STAGING_HOST = 'preview.test'
  const payload = {
    sources: { editions: [['register1912', 1911, 1912]], reports: [] },
    [code.slice(0, 2)]: {
      [code.slice(2, 26)]: {
        name: 'Winter Finch',
        returns: [[1912, 5, 'line']],
        register: [[0, 22]],
        das: [
          [1911, '1234.1', [1912]],
          [1913, '5678.1', []],
        ],
      },
    },
  }
  const bucket = (payload[alternate.slice(0, 2)] ??= {})
  bucket[alternate.slice(2, 26)] = { name: 'Autumn Robin', returns: [[1930, 44, 'line']] }
  env.ASSETS = {
    fetch: async (url) => {
      const name = url.match(/guide\/(\w+).bin$/)[1]
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(Buffer.from(name))
      return new Response(
        Buffer.concat([
          iv,
          cipher.update(gzipSync(JSON.stringify(payload[name] || {}))),
          cipher.final(),
          cipher.getAuthTag(),
        ]),
      )
    },
  }
}
