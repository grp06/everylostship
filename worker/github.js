// Only request GitHub's own URLs. Never forward a user's URL, token or headers.
export async function proof(gist, challenge, check) {
  const get = async (url) => {
    try {
      return await fetch(url, { headers: { 'User-Agent': 'EveryLostShip' }, redirect: 'manual' })
    } catch {
      check(false, 'GitHub could not be reached. Retry verification.', 502)
    }
  }
  const read = async (resp, limit) => {
    check(resp.ok, 'Could not read that gist. Check the URL or try again later.', 409)
    let bytes = 0,
      text = ''
    const decoder = new TextDecoder()
    for await (const chunk of resp.body) {
      bytes += chunk.byteLength
      check(bytes <= limit, 'Use a small, single-file gist.')
      text += decoder.decode(chunk, { stream: true })
    }
    return text + decoder.decode()
  }
  const mismatch = 'The gist must contain the exact challenge under everylostship.txt.'
  const api = await get('https://api.github.com/gists/' + gist)
  if (api.status !== 403 && api.status !== 429) {
    let parsed
    const json = await read(api, 100000)
    try {
      parsed = JSON.parse(json)
    } catch {
      check(false, 'Invalid GitHub response.', 502)
    }
    check(
      parsed.owner?.id &&
        parsed.owner?.login &&
        parsed.files?.['everylostship.txt']?.content?.trim() === challenge,
      mismatch,
    )
    return parsed.owner
  }
  // Anonymous API quotas are shared by a whole edge location. In that case
  // use GitHub's canonical redirect and require the numeric ID in GitHub's
  // own author header, before the filename, content or any comments.
  const redirect = await get('https://gist.github.com/' + gist)
  const location = redirect.headers.get('location') || ''
  const canonical = location.match(/^https:\/\/gist\.github\.com\/([a-z0-9-]{1,39})\/([a-f0-9]+)$/i)
  check(
    redirect.status === 302 && canonical?.[2] === gist,
    'Could not read the gist owner. Retry later.',
    409,
  )
  const login = canonical[1]
  const raw = await get(
    'https://gist.githubusercontent.com/' + login + '/' + gist + '/raw/everylostship.txt',
  )
  check((await read(raw, 1024)).trim() === challenge, mismatch)
  const page = await read(await get(location), 250000)
  const header = page.split('<h1')[0]
  const author = header.match(
    /<a [^>]*data-hovercard-type="user"[^>]*href="\/([a-z0-9-]+)"><img class="avatar avatar-user" src="https:\/\/avatars\.githubusercontent\.com\/u\/(\d+)\?/i,
  )
  check(
    author?.[1] === login && Number.isSafeInteger(Number(author[2])),
    'Could not verify the GitHub account. Retry later.',
    502,
  )
  return { login, id: Number(author[2]) }
}
