import { expect, test } from '@playwright/test'

import { hasBuild, send, startApp } from './support/app-server'

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

// One server with PRIVATE_HOSTS set, called by two names: `localhost` is listed, `127.0.0.1` is a public host.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

let app: Awaited<ReturnType<typeof startApp>>

test.beforeAll(async () => {
  app = await startApp({ PRIVATE_HOSTS: 'localhost' })
})

test.afterAll(() => app?.stop())

const onPrivateHost = (headers: Record<string, string> = {}) => ({ ...headers, host: `localhost:${app.port}` })
const onPublicHost = (headers: Record<string, string> = {}) => ({ ...headers, host: `127.0.0.1:${app.port}` })

/** The headers of a signed-in admin, as a browser or a script would send them. */
async function signedIn() {
  const login = await send(app.port, '/api/users/login', {
    body: JSON.stringify(ADMIN),
    headers: onPrivateHost({ 'content-type': 'application/json' }),
    method: 'POST',
  })
  return { cookie: `payload-token=${JSON.parse(login.body).token}` }
}

/** A multipart upload to the media collection. */
function upload(name: string, file: Buffer, headers: Record<string, string>) {
  const boundary = 'private-hosts-spec'
  const part = (disposition: string) => `--${boundary}\r\nContent-Disposition: form-data; ${disposition}\r\n`
  return {
    body: Buffer.concat([
      Buffer.from(`${part('name="_payload"')}\r\n${JSON.stringify({ alt: 'A red field' })}\r\n`),
      Buffer.from(`${part(`name="file"; filename="${name}"`)}Content-Type: image/png\r\n\r\n`),
      file,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
    headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
    method: 'POST',
  }
}

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']

test.describe('the API', () => {
  test('works on a private host', async () => {
    const words = await send(app.port, '/api/words?limit=1', { headers: onPrivateHost() })
    expect(words.status).toBe(200)
    expect(JSON.parse(words.body).docs).toHaveLength(1)

    const login = await send(app.port, '/api/users/login', {
      body: JSON.stringify(ADMIN),
      headers: onPrivateHost({ 'content-type': 'application/json' }),
      method: 'POST',
    })
    expect(login.status).toBe(200)
  })

  test('is a plain 404 on a public host, whatever the method', async () => {
    for (const method of [...METHODS, 'PROPFIND', 'QUERY']) {
      for (const path of ['/api/words', '/api/users/login', '/api/media', '/api/no-such-thing']) {
        const answer = await send(app.port, path, { headers: onPublicHost(), method })
        expect({ method, path, status: answer.status }).toEqual({ method, path, status: 404 })
        expect(answer.body).toBe(method === 'HEAD' ? '' : 'Not Found')
      }
    }
  })

  test('is a plain 404 on a public host for requests with a body', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const answer = await send(app.port, '/api/users/login', {
        body: JSON.stringify(ADMIN),
        headers: onPublicHost({ 'content-type': 'application/json', 'x-payload-http-method-override': 'GET' }),
        method,
      })
      expect(answer).toMatchObject({ body: 'Not Found', status: 404 })
      expect(answer.headers['set-cookie']).toBeUndefined()
    }
  })

  test('tells an editor on a private host that a file over 10 MB is too large', async () => {
    const answer = await send(app.port, '/api/media', upload('large.png', Buffer.alloc(12 * 1024 * 1024), onPrivateHost(await signedIn())))

    expect(answer.status).toBe(400)
    expect(answer.body).toContain('5 MB')
  })

  test('is a plain 404 on a public host for a body over 10 MB', async () => {
    const answer = await send(app.port, '/api/media', upload('large.png', Buffer.alloc(12 * 1024 * 1024), onPublicHost(await signedIn())))

    expect(answer).toMatchObject({ body: 'Not Found', status: 404 })
  })
})
