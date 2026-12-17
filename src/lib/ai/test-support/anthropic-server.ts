import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { Behaviour, OutsideWorld } from './contract'

type Json = Record<string, unknown>
interface Block {
  source?: { data: string; media_type: string }
  text?: string
  type: string
}

/** What the API answers, in its format: a status with a body, or nothing at all. */
export type Reply = { body: Json; headers?: Record<string, string>; status: number } | 'hang up' | 'silence'

export const usage = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0, input_tokens: 40, output_tokens: 25 }

export const message = (text: string, changes: Json = {}): Reply => ({
  body: {
    content: [
      { signature: 'c2ln', thinking: '', type: 'thinking' },
      { text, type: 'text' },
    ],
    id: 'msg_1',
    model: 'claude-sonnet-5-5',
    role: 'assistant',
    stop_details: null,
    stop_reason: 'end_turn',
    stop_sequence: null,
    type: 'message',
    usage,
    ...changes,
  },
  status: 200,
})

/** An error as the API words it. The SDK waits as long as `retry-after-ms` says before it asks again. */
export const problem = (status: number, type: string, text = 'A problem.'): Reply => ({
  body: { error: { message: text, type }, request_id: 'req_1', type: 'error' },
  headers: { 'request-id': 'req_1', 'retry-after-ms': '1' },
  status,
})

function replyTo(behaviour: Behaviour): Reply {
  if (typeof behaviour === 'object') return message(behaviour.answers)
  switch (behaviour) {
    case 'cuts the answer off':
      return message('Es hei', { stop_reason: 'max_tokens' })
    case 'is busy':
      return problem(429, 'rate_limit_error')
    case 'is silent':
      return 'silence'
    case 'refuses':
      return message('I ca', { stop_details: { category: null, explanation: null, type: 'refusal' }, stop_reason: 'refusal' })
    case 'rejects the key':
      return problem(401, 'authentication_error', 'invalid x-api-key')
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
