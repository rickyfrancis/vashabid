import { describe, expect, test, vi } from 'vitest'

import type { AiService, StructuredRequest } from '@/lib/ai'
import { nameCorrectionTopics, type TopicChoice } from './correction-topics'
import type { Grade } from './grade'

const corrections: Grade['corrections'] = [
  { better: 'weil ich krank bin', importance: 'high', quote: 'weil ich bin krank', why: { english: 'The verb goes to the end.', german: 'Das Verb steht am Ende.' } },
  { better: 'Ich kann leider', importance: 'medium', quote: 'leider ich kann', why: { english: 'The verb comes second.', german: 'Das Verb steht an zweiter Stelle.' } },
  { better: 'Grüßen', importance: 'low', quote: 'Grüsen', why: { english: 'Spelling.', german: 'Rechtschreibung.' } },
]
const topics: TopicChoice[] = [
  { id: 4, key: 'subordinate-clauses', level: 'B1', name: 'Nebensätze' },
  { id: 9, key: 'word-order', level: 'A2', name: 'Satzstellung' },
]

async function asked(answer: unknown) {
  const structured = vi.fn().mockResolvedValue(answer)
  const named = await nameCorrectionTopics({ structured } as unknown as AiService, { account: { id: 7 }, corrections, topics })
  return { named, request: structured.mock.calls[0]?.[0] as StructuredRequest<{ topics: (null | string)[] }> | undefined }
}

describe("the grammar topic of each correction of a letter (#147)", () => {
  test('is asked once, as an explanation, with the corrections and the topics as data', async () => {
    const { request } = await asked({ kind: 'answered', value: { topics: [null, null, null] } })
    expect(request).toMatchObject({ account: { id: 7 }, purpose: 'explanation' })
    expect(request!.data).toEqual([
      {
        name: 'corrections',
        text: '1. Written: weil ich bin krank\n   Better: weil ich krank bin\n   Why: The verb goes to the end.\n' +
          '2. Written: leider ich kann\n   Better: Ich kann leider\n   Why: The verb comes second.\n' +
          '3. Written: Grüsen\n   Better: Grüßen\n   Why: Spelling.',
      },
      { name: 'topics', text: 'subordinate-clauses: Nebensätze (B1)\nword-order: Satzstellung (A2)' },
    ])
    expect(request!.instructions).not.toContain('weil')
  })

  test('takes a known topic for each correction, in their order', async () => {
    expect((await asked({ kind: 'answered', value: { topics: ['subordinate-clauses', 'word-order', null] } })).named).toEqual([4, 9, null])
  })

  test('counts a topic that is not in the list as none, and a missing answer as none; one too many is dropped', async () => {
    expect((await asked({ kind: 'answered', value: { topics: ['relative-clauses', 'Satzstellung'] } })).named).toEqual([null, null, null])
    expect((await asked({ kind: 'answered', value: { topics: [null, null, 'word-order', 'word-order'] } })).named).toEqual([null, null, 9])
  })

  test('is null when there is no answer, and nothing is asked without corrections or topics', async () => {
    expect((await asked({ kind: 'not-allowed' })).named).toBeNull()
    const structured = vi.fn()
    const ai = { structured } as unknown as AiService
    expect(await nameCorrectionTopics(ai, { account: { id: 7 }, corrections: [], topics })).toEqual([])
    expect(await nameCorrectionTopics(ai, { account: { id: 7 }, corrections, topics: [] })).toEqual([null, null, null])
    expect(structured).not.toHaveBeenCalled()
  })
})
