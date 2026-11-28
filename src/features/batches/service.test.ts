import type { Batch, CefrMilestone, Word } from '@payload-types'
import { describe, expect, test } from 'vitest'

import type { BatchRepositoryPort, CefrMilestonesRepositoryPort } from './repository'
import { BatchService } from './service'

function batch(number: number, overrides: Partial<Batch> = {}): Batch {
  return {
    batch: number,
    coverageSpoken: 60 + number,
    coverageWritten: 40 + number,
    createdAt: '2026-11-28T00:00:00.000Z',
    gainSpoken: number === 1 ? 61 : 1,
    gainWritten: number === 1 ? 41 : 1,
    id: 100 + number,
    importKey: String(number),
    lifecycleStatus: 'active',
    updatedAt: '2026-11-28T00:00:00.000Z',
    words: 100,
    ...overrides,
  }
}

function word(rank: number, overrides: Partial<Word> = {}): Word {
  return {
    batch: Math.ceil(rank / 100),
    cefrLevel: 'A1',
    createdAt: '2026-11-28T00:00:00.000Z',
    english: { meanings: [{ meaning: `term ${rank}` }] },
    headword: `wort${rank}`,
    id: rank,
    lemma: `wort${rank}`,
    lifecycleStatus: 'active',
    rank,
    slug: `wort${rank}`,
    updatedAt: '2026-11-28T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }
}

const milestones: CefrMilestone = {
  id: 1,
  milestones: [
    { batch: 2, cefrLevel: 'A1', id: 'a', learntWords: 754, ratedWords: 1467, share: 0.514 },
    { batch: 15, cefrLevel: 'A2', id: 'b', learntWords: 1234, ratedWords: 2405, share: 0.5131 },
  ],
}

/** In-memory repositories with the contract of the Payload ones. */
function service({
  batches = [batch(1), batch(2), batch(3)],
  words = [] as Word[],
  cefr = milestones as CefrMilestone | null,
} = {}) {
  const batchRepository: BatchRepositoryPort = {
    findAll: async () => [...batches].sort((a, b) => a.batch - b.batch),
    findByNumber: async (number) => batches.find((entry) => entry.batch === number) ?? null,
    findWordsOfBatch: async (number) =>
      words
        .filter((entry) => entry.batch === number)
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)),
  }
  const milestonesRepository: CefrMilestonesRepositoryPort = { find: async () => cefr }
  return new BatchService(batchRepository, milestonesRepository)
}

describe('BatchService: the batch list', () => {
  test('lists every batch in order with the coverage after it and what it adds', async () => {
    const page = await service().getListPage()

    expect(page.batches.map((entry) => entry.batch)).toEqual([1, 2, 3])
    expect(page.batches[1]).toMatchObject({
      batch: 2,
      coverage: { spoken: 62, written: 42 },
      gain: { spoken: 1, written: 1 },
      words: 100,
    })
  })

  test('shows where each CEFR level is reached, on the milestones and on the batch that reaches it', async () => {
    const page = await service().getListPage()

    expect(page.milestones).toEqual([
      { batch: 2, batchListed: true, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 },
      { batch: 15, batchListed: false, cefrLevel: 'A2', learntWords: 1234, ratedWords: 2405, share: 0.5131 },
    ])
    expect(page.batches.map((entry) => entry.cefrLevelsReached)).toEqual([[], ['A1'], []])
  })

  test('has no milestones before the first Wörter import', async () => {
    const page = await service({ cefr: null }).getListPage()

    expect(page.milestones).toEqual([])
  })
})

describe('BatchService: a batch page', () => {
  test("lists the batch's words in rank order with the coverage the batch adds", async () => {
    const words = [word(103), word(101, { english: { meanings: [] } }), word(102), word(7)]

    const page = await service({ words }).getBatchPage('2')

    expect(page).toMatchObject({
      batch: 2,
      coverage: { spoken: 62, written: 42 },
      gain: { spoken: 1, written: 1 },
      next: 3,
      previous: 1,
      wordCount: 100,
    })
    expect(page?.words.map((entry) => [entry.rank, entry.slug, entry.support.english])).toEqual([
      [101, 'wort101', null],
      [102, 'wort102', 'term 102'],
      [103, 'wort103', 'term 103'],
    ])
  })

  test('shows a noun with its article apart from the headword', async () => {
    const mann = word(181, { gender: 'der', headword: 'der Mann', slug: 'der-mann', wordType: 'noun' })

    const page = await service({ words: [mann] }).getBatchPage('2')

    expect(page?.words[0]).toMatchObject({ article: 'der', headword: 'Mann' })
  })

  test('names the CEFR levels reached at the batch', async () => {
    const page = await service().getBatchPage('2')

    expect(page?.cefrLevelsReached).toEqual(['A1'])
  })

  test('the first and last batches have no previous and no next batch', async () => {
    expect(await service().getBatchPage('1')).toMatchObject({ previous: null })
    expect(await service().getBatchPage('3')).toMatchObject({ next: null })
  })

  test('is not found for a batch Wörter does not have or a number that is not a batch number', async () => {
    for (const param of ['4', '0', '-1', '1.5', '01', 'eins', '']) {
      expect(await service().getBatchPage(param)).toBeNull()
    }
  })
})

describe('BatchService: hide vulgar and offensive words', () => {
  // Until #22's meanings are on the Word type, a meaning's usage labels ride along untyped.
  const words = [
    word(1),
    word(2, { usageLabels: ['vulgar'] }),
    { ...word(3), meanings: [{ usageLabels: ['colloquial'] }, { usageLabels: ['offensive'] }] } as Word,
    word(4, { usageLabels: ['colloquial'] }),
  ]

  test('with the option on, leaves out words labelled vulgar or offensive on the word or any meaning', async () => {
    const page = await service({ words }).getBatchPage('1', {
      hideVulgarAndOffensiveWords: true,
    })

    expect(page?.words.map((entry) => entry.rank)).toEqual([1, 4])
    expect(page?.hiddenWords).toBe(2)
  })

  test('with the option off, shows the plain view: every word', async () => {
    const page = await service({ words }).getBatchPage('1', {
      hideVulgarAndOffensiveWords: false,
    })

    expect(page?.words.map((entry) => entry.rank)).toEqual([1, 2, 3, 4])
    expect(page?.hiddenWords).toBe(0)
  })

  test('without options, shows the plain view', async () => {
    const page = await service({ words }).getBatchPage('1')

    expect(page?.words).toHaveLength(4)
  })
})
