import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { request } from 'node:http'
import { createServer, type AddressInfo } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

/** Whether `pnpm build` has run: `startApp` serves that build. */
export const hasBuild = existsSync('.next/BUILD_ID')

/**
 * Starts the production build on a free port with these settings, some of which may need the port. Rejects with the
 * app's output if it stops instead.
 */
export async function startApp(settings: Record<string, string> | ((port: number) => Record<string, string>)) {
  const port = await freePort()
  const env = typeof settings === 'function' ? settings(port) : settings
  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], {
    env: {
      ...process.env,
      // No test calls a provider of AI.
      AI_PROVIDER: '',
      API_RATE_LIMIT: '1000',
      FEEDBACK_RATE_LIMIT: '1000',
      LOGIN_RATE_LIMIT: '1000',
      NODE_ENV: 'production',
      SIGNUP_RATE_LIMIT: '1000',
      ...env,
    },
  })
  let output = ''
  app.stdout.on('data', (data) => (output += data))
  app.stderr.on('data', (data) => (output += data))

  const stop = async () => {
    if (app.exitCode !== null || app.signalCode !== null) return
    const closed = new Promise((resolve) => app.once('close', resolve))
    app.kill()
    // It waits for open connections, and a browser keeps some on which it never asks for anything.
    const force = setTimeout(() => app.kill('SIGKILL'), 3_000)
    await closed
    clearTimeout(force)
  }

  for (const deadline = Date.now() + 60_000; ; await wait(200)) {
    if (app.exitCode !== null) throw new Error(`The app stopped with exit code ${app.exitCode}:\n${output}`)
    // A site for members only sends a visitor to sign in.
    if (await send(port, '/en').then(({ status }) => status === 200 || status === 307, () => false)) break
    if (Date.now() > deadline) {
      await stop()
      throw new Error(`The app did not answer:\n${output}`)
    }
  }

  return { output: () => output, port, stop }
}

export interface Answer {
  body: string
  headers: Record<string, string | string[] | undefined>
  status: number
}

/** One request, sent as written: no tidying of the path, no redirect followed, any `Host`. */
export function send(
  port: number,
  path: string,
  { body, headers = {}, method = 'GET' }: { body?: Buffer | string; headers?: Record<string, string>; method?: string } = {},
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const length = body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }
    const sent = request({ headers: { ...length, ...headers }, host: '127.0.0.1', method, path, port }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk) => chunks.push(chunk))
      response.on('error', reject)
      response.on('end', () =>
        resolve({
          body: Buffer.concat(chunks).toString('latin1'),
          headers: response.headers,
          status: response.statusCode ?? 0,
        }),
      )
    })
    sent.on('error', reject)
    sent.end(body)
  })
}

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const { port } = server.address() as AddressInfo
  await new Promise((resolve) => server.close(resolve))
  return port
}
