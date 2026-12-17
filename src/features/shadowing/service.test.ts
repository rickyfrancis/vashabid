import { describe, expect, test } from 'vitest'

import type { RecordedSentence, Shadower } from './choice'
import { InMemoryShadowedSentences, InMemoryShadowingSentences } from './in-memory'
import { ShadowingService } from './service'

const NOW = new Date('2026-12-17T23:30:00.000Z')
const LEARNER = { id: 7 }
const OTHER = { id: 8 }
const VULGAR = 99

function recorded(id: number, germanSentence: string, overrides: Partial<RecordedSentence> = {}): RecordedSentence {
  return { batch: 1, germanSentence, id, order: id, ownWord: null, rank: 1, source: 'example', tokens: [{ end: 3, start: 0, word: 1 }], ...overrides }
}

const visitor: Shadower = { currentBatch: 1, kind: 'visitor', knownWords: new Set(), lastShadowed: new Map(), sortsByComprehension: false }

function setup() {
  const sentences = new InMemoryShadowingSentences(
    [
      recorded(1, 'Ich bin müde.'),
      recorded(2, 'So ein Mist!', { ownWord: VULGAR }),
      recorded(3, 'Ich  bin müde.', { source: 'reading' }),
      recorded(4, 'Es regnet.'),
    ],
    new Set([VULGAR]),
  )
  const shadowed = new InMemoryShadowedSentences()
  return { sentences, service: new ShadowingService(sentences, () => shadowed), shadowed }
}

describe("a session's sentences", () => {
  test('come with what the page shows and plays', async () => {
    const { service } = setup()
    const { more, sentences } = await service.sentencesFor(visitor, { hideVulgarAndOffensiveWords: false })
    expect(more).toBe(false)
    expect(sentences.map(({ germanSentence }) => germanSentence)).toEqual(['Ich bin müde.', 'So ein Mist!', 'Es regnet.'])
    expect(sentences[0]).toEqual({
      germanSentence: 'Ich bin müde.',
      recordingCredit: null,
      recordingUrl: 'https://tatoeba.org/audio/download/1',
      ref: 'example-1',
      translation: { bangla: null, english: 'Ich bin müde. (en)' },
    })
  })

  test('leave out hidden words only when the learner hides them', async () => {
    const { service } = setup()
    const { sentences } = await service.sentencesFor(visitor, { asked: 'example-2', hideVulgarAndOffensiveWords: true })
    expect(sentences.map(({ ref }) => ref)).toEqual(['example-1', 'example-4'])
  })

  test('that were archived meanwhile are left out', async () => {
    const { sentences: port, service } = setup()
    port.archive('example-1')
    const { sentences } = await service.sentencesFor(visitor, { hideVulgarAndOffensiveWords: false })
    expect(sentences.map(({ ref }) => ref)).toEqual(['example-2', 'example-4'])
  })
})

describe('keeping a shadowed sentence', () => {
  test('makes one record per learner, text and UTC day, however often it is sent', async () => {
    const { service, shadowed } = setup()
    const keep = { rating: null, ref: 'example-1' }
    const [first, again] = await Promise.all([service.keep(keep, LEARNER, NOW), service.keep(keep, LEARNER, NOW)])
    expect(first).toEqual({ record: expect.any(Number) })
    expect(again).toEqual(first)
    // The same German sentence as a reading sentence.
    expect(await service.keep({ rating: null, ref: 'reading-3' }, LEARNER, NOW)).toEqual(first)
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: null, sentence: 'Ich bin müde.' }])

    await service.keep(keep, LEARNER, new Date('2026-12-18T00:00:00.000Z'))
    expect(shadowed.of(7)).toHaveLength(2)
    expect(shadowed.of(8)).toEqual([])
    await service.keep(keep, OTHER, NOW)
    expect(shadowed.of(8)).toHaveLength(1)
  })

  test("keeps the learner's rating, which they can change but not lose by shadowing it again", async () => {
    const { service, shadowed } = setup()
    await service.keep({ rating: null, ref: 'example-1' }, LEARNER, NOW)
    await service.keep({ rating: 'hard', ref: 'example-1' }, LEARNER, NOW)
    await service.keep({ rating: null, ref: 'example-1' }, LEARNER, NOW)
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'hard', sentence: 'Ich bin müde.' }])
    await service.keep({ rating: 'easy', ref: 'example-1' }, LEARNER, NOW)
    expect(shadowed.of(7)[0].rating).toBe('easy')
  })

  test("keeps nothing of a visitor's", async () => {
    const { service, shadowed } = setup()
    expect(await service.keep({ rating: null, ref: 'example-1' }, null, NOW)).toBe('visitor')
    expect(shadowed.count).toBe(0)
  })

  test.each([
    { rating: null, ref: 'example-999' },
    { rating: null, ref: 'reading-1' },
    { rating: null, ref: 'Ich bin müde.' },
    { rating: null, ref: undefined },
    { rating: 'perfect', ref: 'example-1' },
  ])('refuses what is no recorded sentence, or no rating: %o', async (input) => {
    const { service, shadowed } = setup()
    expect(await service.keep(input, LEARNER, NOW)).toBe('error')
    expect(shadowed.count).toBe(0)
  })
})

describe('rating a shadowed sentence', () => {
  const BEFORE_MIDNIGHT = new Date('2026-12-17T23:59:00.000Z')
  const NEXT_DAY = new Date('2026-12-18T00:01:00.000Z')
  const SENTENCE = 'Ich bin müde.'

  async function kept(service: ShadowingService, now: Date, learner = LEARNER): Promise<number> {
    const answer = await service.keep({ rating: null, ref: 'example-1' }, learner, now)
    if (typeof answer === 'string') throw new Error(answer)
    return answer.record
  }

  test('changes the record its completion made, also after midnight UTC, and counts no second day', async () => {
    const { service, shadowed } = setup()
    const record = await kept(service, BEFORE_MIDNIGHT)
    // The service has no clock to rate by: there is no day to get wrong.
    expect(await service.rate({ rating: 'hard', record }, LEARNER)).toEqual({ record })
    expect(shadowed.of(7)).toEqual([{ day: '2026-12-17', rating: 'hard', sentence: SENTENCE }])
    expect(await shadowed.findShadowedDays(7, '2026-12-01')).toEqual([{ day: '2026-12-17', sentences: 1 }])
  })

  test('of a sentence shadowed on both days changes only the day it is given for', async () => {
    const { service, shadowed } = setup()
    const before = await kept(service, BEFORE_MIDNIGHT)
    const after = await kept(service, NEXT_DAY)
    await service.rate({ rating: 'hard', record: before }, LEARNER)
    await service.rate({ rating: 'easy', record: after }, LEARNER)
    expect(shadowed.of(7)).toEqual([
      { day: '2026-12-17', rating: 'hard', sentence: SENTENCE },
      { day: '2026-12-18', rating: 'easy', sentence: SENTENCE },
    ])
  })

  test('works for a sentence that was archived after it was shadowed', async () => {
    const { sentences, service, shadowed } = setup()
    const record = await kept(service, NOW)
    sentences.archive('example-1')
    expect(await service.rate({ rating: 'ok', record }, LEARNER)).toEqual({ record })
    expect(shadowed.of(7)[0].rating).toBe('ok')
  })

  test("never makes a record, and never changes another learner's", async () => {
    const { service, shadowed } = setup()
    const theirs = await kept(service, NOW, OTHER)
    expect(await service.rate({ rating: 'hard', record: theirs }, LEARNER)).toBe('error')
    expect(await service.rate({ rating: 'hard', record: theirs + 1 }, LEARNER)).toBe('error')
    expect(await service.rate({ rating: 'hard', record: theirs }, null)).toBe('visitor')
    expect(shadowed.of(7)).toEqual([])
    expect(shadowed.of(8)).toEqual([{ day: '2026-12-17', rating: null, sentence: SENTENCE }])
  })

  test('refuses what is no rating, or no record', async () => {
    const { service, shadowed } = setup()
    const record = await kept(service, NOW)
    for (const rating of [null, undefined, 'perfect']) expect(await service.rate({ rating, record }, LEARNER)).toBe('error')
    for (const wrong of [String(record), null, undefined, 1.5, -1, 2 ** 31, Number.NaN]) {
      expect(await service.rate({ rating: 'hard', record: wrong }, LEARNER)).toBe('error')
    }
    expect(shadowed.of(7)[0].rating).toBeNull()
  })
})

test('sentences the learner shadowed come last in their next session', async () => {
  const { service } = setup()
  await service.keep({ rating: null, ref: 'example-1' }, LEARNER, NOW)
  const learner: Shadower = { ...visitor, kind: 'learner', lastShadowed: await service.lastShadowedBy(LEARNER) }
  const { sentences } = await service.sentencesFor(learner, { hideVulgarAndOffensiveWords: false })
  expect(sentences.map(({ ref }) => ref)).toEqual(['example-2', 'example-4', 'example-1'])
})
