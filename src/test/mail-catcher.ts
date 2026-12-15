import { createServer, type AddressInfo, type Socket } from 'node:net'

export interface CaughtEmail {
  from: string
  headers: Record<string, string>
  html: string
  raw: string
  subject: string
  text: string
  to: string[]
}

/** `accepts` takes every email; `refuses` says no to every recipient, and names them; `silent` never says a word. */
export type CatcherMood = 'accepts' | 'refuses' | 'silent'

/** A mail server on this machine that keeps what it gets. Nothing sent to it goes anywhere. */
export async function catchMail(port = 0) {
  const emails: CaughtEmail[] = []
  const sockets = new Set<Socket>()
  let mood: CatcherMood = 'accepts'
  let connections = 0

  const server = createServer((socket) => {
    connections += 1
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    if (mood === 'silent') return

    const say = (line: string) => socket.write(`${line}\r\n`)
    let received = ''
    let envelope = { from: '', to: [] as string[] }
    let inData = false

    const command = (line: string) => {
      const verb = line.slice(0, 4).toUpperCase()
      if (verb === 'EHLO') return say('250-catcher\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME')
      if (verb === 'STAR') return say('502 No encryption here')
      if (verb === 'AUTH') return say('235 Welcome')
      if (verb === 'MAIL') {
        envelope = { from: address(line), to: [] }
        return say('250 OK')
      }
      if (verb === 'RCPT') {
        if (mood === 'refuses') return say(`550 No mailbox here for ${address(line)}`)
        envelope.to.push(address(line))
        return say('250 OK')
      }
      if (verb === 'DATA') {
        inData = true
        return say('354 Go on')
      }
      if (verb === 'QUIT') {
        say('221 Bye')
        return socket.end()
      }
      return say('250 OK')
    }

    say('220 catcher')
    socket.setEncoding('latin1')
    socket.on('data', (chunk) => {
      received += chunk
      while (true) {
        const end = received.indexOf(inData ? '\r\n.\r\n' : '\r\n')
        if (end === -1) return
        const part = received.slice(0, end)
        received = received.slice(end + (inData ? 5 : 2))
        if (!inData) {
          command(part)
          continue
        }
        inData = false
        emails.push(read(part.replace(/^\.\./gm, '.'), envelope))
        say('250 Kept')
      }
    })
  })

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))

  return {
    close: async () => {
      for (const socket of sockets) socket.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
    /** How often anybody has called, whatever came of it. */
    connections: () => connections,
    emails,
    port: (server.address() as AddressInfo).port,
    setMood: (next: CatcherMood) => {
      mood = next
    },
    /** The emails to one address, once there are this many of them. */
    async to(recipient: string, count = 1, withinMs = 10_000): Promise<CaughtEmail[]> {
      for (const deadline = Date.now() + withinMs; ; await new Promise((resolve) => setTimeout(resolve, 25))) {
        const found = emails.filter(({ to }) => to.includes(recipient))
        if (found.length >= count) return found
        if (Date.now() > deadline) throw new Error(`${found.length} of ${count} emails came for ${recipient}`)
      }
    },
  }
}

const address = (line: string) => /<([^>]*)>/.exec(line)?.[1] ?? ''

function read(raw: string, envelope: { from: string; to: string[] }): CaughtEmail {
  const { body, headers } = split(raw)
  const boundary = /boundary="?([^";]+)"?/.exec(headers['content-type'] ?? '')?.[1]
  const parts = boundary
    ? body
        .split(`--${boundary}`)
        .slice(1, -1)
        .map((part) => split(part.replace(/^\r\n/, '')))
    : [{ body, headers }]
  const part = (type: string) => {
    const found = parts.find(({ headers }) => headers['content-type']?.startsWith(type))
    return found ? decode(found.body, found.headers['content-transfer-encoding']) : ''
  }
  return { ...envelope, headers, html: part('text/html'), raw, subject: words(headers.subject ?? ''), text: part('text/plain') }
}

function split(message: string) {
  const end = message.indexOf('\r\n\r\n')
  const headers: Record<string, string> = {}
  for (const line of message.slice(0, end).replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
    const colon = line.indexOf(':')
    headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim()
  }
  return { body: message.slice(end + 4), headers }
}

function decode(body: string, encoding = '7bit'): string {
  if (encoding.toLowerCase() === 'base64') return Buffer.from(body, 'base64').toString('utf8')
  if (encoding.toLowerCase() === 'quoted-printable') return quotedPrintable(body.replace(/=\r\n/g, ''))
  return Buffer.from(body, 'latin1').toString('utf8')
}

const quotedPrintable = (text: string) =>
  Buffer.from(
    text.replace(/=([\dA-F]{2})/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16))),
    'latin1',
  ).toString('utf8')

/** Encoded words (`=?UTF-8?B?…?=`) as text. */
const words = (header: string) =>
  header
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, kind: string, text: string) =>
      kind.toLowerCase() === 'b' ? Buffer.from(text, 'base64').toString('utf8') : quotedPrintable(text.replaceAll('_', ' ')),
    )
