import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { Behaviour, OutsideWorld } from './contract'

type Json = Record<string, unknown>
interface Block {
  source?: { data: string; media_type: string }
  text?: string
  type: string
}

/**
 * What the API answers, in its format: a message as a stream of events, an error with its status, or nothing at all.
 * `ends` says what happens after the events: the end, a broken connection, or silence.
 */
export type Reply =
  | { body: Json; headers?: Record<string, string>; status: number }
  | { ends?: 'hang up' | 'silence'; events: Json[] }
  | 'hang up'
  | 'silence'

export const usage = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0, input_tokens: 40, output_tokens: 25 }

interface MessageChanges {
  stop_reason?: string
  usage?: typeof usage
}

/** The events of a whole message, with a thinking block before the text, as these models send it. */
export const message = (text: string, { stop_reason = 'end_turn', usage: used = usage }: MessageChanges = {}) => ({
  events: [
    {
      message: {
        content: [],
        id: 'msg_1',
        model: 'claude-sonnet-5-5',
        role: 'assistant',
        stop_reason: null,
        stop_sequence: null,
        type: 'message',
        usage: { ...used, output_tokens: 1 },
      },
      type: 'message_start',
    },
    { content_block: { signature: '', thinking: '', type: 'thinking' }, index: 0, type: 'content_block_start' },
    { delta: { signature: 'c2ln', type: 'signature_delta' }, index: 0, type: 'content_block_delta' },
    { index: 0, type: 'content_block_stop' },
    { type: 'ping' },
    { content_block: { text: '', type: 'text' }, index: 1, type: 'content_block_start' },
    { delta: { text, type: 'text_delta' }, index: 1, type: 'content_block_delta' },
    { index: 1, type: 'content_block_stop' },
    { delta: { stop_reason, stop_sequence: null }, type: 'message_delta', usage: { output_tokens: used.output_tokens } },
    { type: 'message_stop' },
  ] as Json[],
})

/** The beginning of a message, and then what `ends` says. */
export const beginning = (ends: 'hang up' | 'silence'): Reply => ({ ends, events: message('Es heißt').events.slice(0, 7) })

/** An error in the middle of a message, after the status 200. */
export const problemInside = (type: string): Reply => ({
  events: [...message('Es heißt').events.slice(0, 7), { error: { message: 'A problem.', type }, type: 'error' }],
})

interface ProblemChanges {
  code?: string
  headers?: Record<string, string>
  text?: string
}

/** An error as the API words it. */
export const problem = (status: number, type: string, { code, headers, text = 'A problem.' }: ProblemChanges = {}): Reply => ({
  body: { error: { message: text, type, ...(code && { details: { error_code: code } }) }, request_id: 'req_1', type: 'error' },
  headers: { 'request-id': 'req_1', ...headers },
  status,
})

function replyTo(behaviour: Behaviour): Reply {
  if (typeof behaviour === 'object') return message(behaviour.answers)
  switch (behaviour) {
    case 'cuts the answer off':
      return message('Es hei', { stop_reason: 'max_tokens' })
    case 'has spent our money':
      return problem(429, 'rate_limit_error', { code: 'enforced_spend_limit_reached' })
    case 'is broken':
      return problem(500, 'api_error')
    case 'is busy':
      return problem(429, 'rate_limit_error', { headers: { 'retry-after': '7' } })
    case 'is silent':
      return 'silence'
    case 'refuses':
      return message('I ca', { stop_reason: 'refusal' })
    case 'rejects the key':
      return problem(401, 'authentication_error', { text: 'invalid x-api-key' })
  }
}

/** A server on this machine that speaks the format of Anthropic's Messages API. It stands in for Anthropic in every test. */
export async function anthropicServer() {
  const requests: { body: Json; headers: Record<string, unknown>; path: string }[] = []
  let replies: Reply[] = [message('Hallo.')]

  const server = createServer((incoming, outgoing: ServerResponse) => {
    const chunks: Buffer[] = []
    incoming.on('data', (chunk) => chunks.push(chunk))
    incoming.on('end', () => {
      requests.push({ body: JSON.parse(Buffer.concat(chunks).toString('utf8')), headers: incoming.headers, path: incoming.url ?? '' })
      // The last one stays.
      const reply = replies.length > 1 ? replies.shift()! : replies[0]
      if (reply === 'silence') return
      if (reply === 'hang up') return incoming.socket.destroy()
      if ('events' in reply) {
        outgoing.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_1' })
        for (const event of reply.events) outgoing.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
        if (!reply.ends) outgoing.end()
        // Not at once: what was written would be lost with the connection.
        if (reply.ends === 'hang up') setTimeout(() => incoming.socket.destroy(), 50)
        return
      }
      outgoing.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers })
      outgoing.end(JSON.stringify(reply.body))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  return {
    baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    async close() {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
    /** One reply after the other; the last one for every request after it. */
    reply(...next: Reply[]) {
      replies = next
    },
    requests,
  }
}

export type AnthropicServer = Awaited<ReturnType<typeof anthropicServer>>

/** The last request, in the words of the contract. */
export function received({ requests }: AnthropicServer): ReturnType<OutsideWorld['received']> {
  const body = requests.at(-1)!.body
  const messages = (body.messages as { content: Block[] | string; role: string }[]).map(({ content, role }) => ({
    blocks: typeof content === 'string' ? [{ text: content, type: 'text' } as Block] : content,
    from: { assistant: 'ai', user: 'learner' }[role] ?? role,
  }))
  return {
    images: messages.flatMap(({ blocks }) => blocks).flatMap(({ source }) => (source ? [{ base64: source.data, type: source.media_type }] : [])),
    instructions: (body.system as Block[]).map(({ text }) => text).join(''),
    messages: messages.map(({ blocks, from }) => ({ from, text: blocks.map(({ text }) => text ?? '').join('') })),
    schema: (body.output_config as { format?: { schema: unknown } }).format?.schema,
  }
}

export const behaveLike = (server: AnthropicServer, behaviour: Behaviour) => server.reply(replyTo(behaviour))
