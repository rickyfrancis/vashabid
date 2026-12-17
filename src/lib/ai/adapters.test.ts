// @vitest-environment node
import { z } from 'zod'

import { AnthropicProvider } from './anthropic/adapter'
import { FakeProvider } from './fake/adapter'
import { anthropicServer, behaveLike, received } from './test-support/anthropic-server'
import { describeAdapter } from './test-support/contract'

describeAdapter('Anthropic', async () => {
  const server = await anthropicServer()
  return {
    asked: () => server.requests.length,
    behave: (behaviour) => behaveLike(server, behaviour),
    close: server.close,
    provider: new AnthropicProvider({ apiKey: 'test-key', baseURL: server.baseURL, models: {} }),
    received: () => received(server),
  }
})

const outcomes = {
  'cuts the answer off': 'cut-off',
  'has spent our money': 'spent',
  'is broken': 'failed',
  'is busy': 'busy',
  'is silent': 'timeout',
  refuses: 'refused',
  'rejects the key': 'wrong-key',
} as const

describeAdapter('fake', async () => {
  const provider = new FakeProvider()
  return {
    asked: () => (provider.last ? 1 : 0),
    behave(behaviour) {
      if (typeof behaviour === 'object') provider.next = { outcome: 'answered', text: behaviour.answers }
      else
        provider.next = {
          outcome: outcomes[behaviour],
        }
    },
    close: async () => {},
    provider,
    received() {
      const { instructions, messages, schema } = provider.last!
      return {
        images: messages
          .flatMap(({ parts }) => parts)
          .flatMap((part) => (typeof part === 'string' ? [] : [{ base64: Buffer.from(part.image).toString('base64'), type: part.type }])),
        instructions,
        messages: messages.map(({ from, parts }) => ({ from, text: parts.filter((part) => typeof part === 'string').join('') })),
        schema: schema && z.toJSONSchema(schema),
      }
    },
  }
})
