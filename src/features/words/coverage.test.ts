import type { Word } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { WordService } from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    batch: 1,
    cefrLevel: 'A1',
    createdAt: '2026-11-28T00:00:00.000Z',
    english: { meanings: [{ meaning: 'be' }] },
    headword: 'sein',
    id: 2,
    lemma: 'sein',
    lifecycleStatus: 'active',
    rank: 2,
    slug: 'sein',
    updatedAt: '2026-11-28T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }
}

describe('word page: coverage up to the word', () => {
  test('shows how much of film and TV German and of the news the words up to it cover', () => {
    const page = new WordService().toDetailPage(
      word({
        measures: {
          coverageShareSpoken: 4.15792,
          coverageShareWritten: 1.99528,
          coverageSpoken: 10.0441,
          coverageWritten: 12.4602,
        },
      }),
      [],
      [],
    )

    expect(page?.coverage).toEqual({ spoken: 10.0441, written: 12.4602 })
    expect(page?.frequency).toEqual({ batch: 1, rank: 2 })
  })

  test('has no coverage for a word without measured figures', () => {
    const page = new WordService().toDetailPage(word({ measures: undefined }), [], [])

    expect(page?.coverage).toBeNull()
  })
})
