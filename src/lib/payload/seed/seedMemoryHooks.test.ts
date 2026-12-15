import type { Payload } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import { MAX_KEYWORD_LENGTH, MAX_SCENE_LENGTH } from '../../../features/memory-hooks/limits'
import { memoryHookSeeds, type MemoryHookSeed } from './data/memory-hooks'
import { seedMemoryHooks } from './seedMemoryHooks'

const seeds: MemoryHookSeed[] = [
  { bangla: { keyword: 'ফাও', reviewed: true, scene: 'একটি দৃশ্য।' }, english: { keyword: 'frown', scene: 'A scene.' }, word: 'die-frau' },
  { english: { keyword: 'haze', scene: 'Another scene.' }, word: 'der-angsthase' },
]

function fakePayload(words: { id: number; slug: string }[], hookedWords: number[] = []) {
  const create = vi.fn(async ({ data }: { data: { word: number } }) => hookedWords.push(data.word))
  const find = vi.fn(async ({ collection, where }: { collection: string; where: Record<string, { in: unknown[] }> }) => ({
    docs:
      collection === 'words'
        ? words.filter(({ slug }) => where.slug.in.includes(slug))
        : hookedWords.filter((word) => where.word.in.includes(word)).map((word) => ({ word })),
  }))
  return { create, payload: { create, find } as unknown as Payload }
}

const frau = { id: 1, slug: 'die-frau' }
const angsthase = { id: 2, slug: 'der-angsthase' }

describe('seedMemoryHooks', () => {
  test('publishes the example hooks once; a second run changes nothing', async () => {
    const { create, payload } = fakePayload([frau, angsthase])

    expect(await seedMemoryHooks(payload, seeds)).toEqual({ created: 2, droppedWordLinks: [], unchanged: 0, updated: 0 })
    expect(create.mock.calls[0][0].data).toEqual({
      _status: 'published',
      bangla: { keyword: 'ফাও', scene: 'একটি দৃশ্য।' },
      english: { keyword: 'frown', scene: 'A scene.' },
      review: { banglaReviewed: true, englishReviewed: true },
      word: 1,
    })
    expect(create.mock.calls[1][0].data).toMatchObject({ review: { banglaReviewed: false } })

    expect(await seedMemoryHooks(payload, seeds)).toEqual({ created: 0, droppedWordLinks: [], unchanged: 2, updated: 0 })
  })

  test("leaves a word's hook as editors have it, and reports a word that is not there", async () => {
    const { create, payload } = fakePayload([frau], [1])

    expect(await seedMemoryHooks(payload, seeds)).toEqual({
      created: 0,
      droppedWordLinks: [{ seed: 'haze', word: 'der-angsthase' }],
      unchanged: 1,
      updated: 0,
    })
    expect(create).not.toHaveBeenCalled()
  })

  test('the examples: one hook a word, within the learners’ limits, with reviewed and unreviewed Bangla', () => {
    expect(new Set(memoryHookSeeds.map(({ word }) => word)).size).toBe(memoryHookSeeds.length)
    for (const { bangla, english } of memoryHookSeeds) {
      for (const text of [english, ...(bangla ? [bangla] : [])]) {
        expect(text.keyword.length).toBeLessThanOrEqual(MAX_KEYWORD_LENGTH)
        expect(text.scene.length).toBeLessThanOrEqual(MAX_SCENE_LENGTH)
      }
    }
    expect(memoryHookSeeds.some(({ bangla }) => bangla?.reviewed === true)).toBe(true)
    expect(memoryHookSeeds.some(({ bangla }) => bangla?.reviewed === false)).toBe(true)
  })
})
