import { expect, test } from 'vitest'
import { z } from 'zod'

import type { ProviderRequest } from '../provider'
import { FakeProvider } from './adapter'

const request: ProviderRequest = { instructions: 'Grade it.', messages: [{ from: 'learner', parts: ['Guten Tag.'] }], purpose: 'grading' }
const send = (schema?: z.ZodType) => new FakeProvider().prepare({ ...request, schema }).send(new AbortController().signal)

test('the fake provider answers without being told what, so that a feature can be tried without a key', async () => {
  expect(await send()).toMatchObject({ outcome: 'answered', text: expect.stringMatching(/fake/) })
})

test('the fake provider makes up an answer in the form of any schema', async () => {
  const schema = z.object({
    comment: z.string().min(40).max(60),
    criteria: z.array(z.object({ level: z.enum(['A', 'B']), name: z.literal('Wortschatz') })).min(2),
    done: z.boolean(),
    hint: z.string().nullable(),
    place: z.union([z.number(), z.string()]),
    points: z.number().int().min(3).max(5),
    scale: z.number().max(-1),
    skipped: z.string().optional(),
  })

  expect(schema.safeParse(JSON.parse((await send(schema)).text)).error?.issues).toBeUndefined()
})
