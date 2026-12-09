import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'
import { VocabularyService } from './vocabulary-service'

const NOW = new Date('2026-11-28T10:00:00.000Z')
const learner = { id: 7 }
const words: Record<string, number> = { 'das-brot': 4 }

function service() {
  const engine = new LearningEngine({
    content: new InMemoryContentIndex([{ batch: 1, id: 4, rank: 4 }]),
    reviews: new InMemoryReviewStates(),
    vocabulary: new InMemoryVocabularyRepository(),
  })
  const findWordId = async (slug: string) => words[slug] ?? null
  return {
    engine,
    service: new VocabularyService(() => engine, findWordId, () => NOW),
  }
}

const context = { dailyNewWordLimit: 20, id: 7, kind: 'learner' as const, options: defaultLearningSetup.options }

describe('VocabularyService.addFromPage', () => {
  test('adds the word of the page to the learner’s vocabulary', async () => {
    const { engine, service: vocabulary } = service()

    expect(await vocabulary.addFromPage({ known: false, slug: 'das-brot' }, learner)).toEqual({
      status: 'learning',
    })
    expect((await engine.load(context)).entryOf(4)).toMatchObject({
      addedAt: NOW,
      addedHow: 'added-from-page',
      known: false,
    })
  })

  test('marks it known, also when it is already in the vocabulary', async () => {
    const { service: vocabulary } = service()

    await vocabulary.addFromPage({ known: false, slug: 'das-brot' }, learner)

    expect(await vocabulary.addFromPage({ known: true, slug: 'das-brot' }, learner)).toEqual({
      status: 'known',
    })
    expect(await vocabulary.addFromPage({ known: false, slug: 'das-brot' }, learner)).toEqual({
      status: 'known',
    })
  })

  test('asks a visitor to sign up and writes nothing', async () => {
    const { service: vocabulary } = service()

    expect(await vocabulary.addFromPage({ known: false, slug: 'das-brot' }, null)).toEqual({
      status: 'visitor',
    })
  })

  test('refuses a word that is not published', async () => {
    const { service: vocabulary } = service()

    expect(await vocabulary.addFromPage({ known: false, slug: 'nope' }, learner)).toEqual({
      status: 'error',
    })
  })
})

describe('VocabularyService.statusOf', () => {
  test('tells whether the word is in the vocabulary, and known', async () => {
    const { service: vocabulary } = service()

    expect(await vocabulary.statusOf('das-brot', null)).toBe('visitor')
    expect(await vocabulary.statusOf('das-brot', learner)).toBe('not-in-vocabulary')
    await vocabulary.addFromPage({ known: false, slug: 'das-brot' }, learner)
    expect(await vocabulary.statusOf('das-brot', learner)).toBe('learning')
    await vocabulary.addFromPage({ known: true, slug: 'das-brot' }, learner)
    expect(await vocabulary.statusOf('das-brot', learner)).toBe('known')
  })
})
