import { describe, expect, test, vi } from 'vitest'

import { PayloadSentenceIndex } from './repository'

const payloadWith = (execute: ReturnType<typeof vi.fn>) => async () => ({ db: { drizzle: { execute } } }) as never

describe('the sentence index', () => {
  test("reads every published, active example and reading sentence as its tokens' words, in one query", async () => {
    const execute = vi.fn(async () => ({
      rows: [
        { kind: 'example', word_ids: [1, null, 2] },
        { kind: 'reading', word_ids: [2] },
      ],
    }))

    const sentences = await new PayloadSentenceIndex(payloadWith(execute)).findSentences()

    expect(sentences.map((sentence) => ({ kind: sentence.kind, words: sentence.tokens.map((token) => token.word) }))).toEqual([
      { kind: 'example', words: [1, null, 2] },
      { kind: 'reading', words: [2] },
    ])
    expect(execute).toHaveBeenCalledTimes(1)
    const query = JSON.stringify(execute.mock.calls[0])
    expect(query).toMatch(/FROM \\"examples\\"/)
    expect(query).toMatch(/FROM \\"reading_pool\\"/)
    expect(query).toMatch(/_status/)
    expect(query).toMatch(/lifecycle_status/)
  })
})
