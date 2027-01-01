import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { WordRepository } from './repository'

/** Lists leave out a word's meaning fields (#22) and its relations (#25): only its page shows them. */
const lightWordFields = {
  collocations: false,
  compounds: false,
  detailedWordTypes: false,
  fixedPrepositions: false,
  meanings: false,
  synonyms: false,
  topSynonyms: false,
  wordFamily: false,
  wordParts: false,
}

describe('WordRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [] })
  })

  test('queries the newest active published word', async () => {
    await new WordRepository().findNewestPublished()

    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      select: lightWordFields,
      limit: 1,
      sort: '-createdAt',
      where: { lifecycleStatus: { equals: 'active' } },
    })
  })

  test('queries deterministic A1 and A2 active published words', async () => {
    await new WordRepository().findBeginnerPublished(7)

    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      select: lightWordFields,
      limit: 7,
      sort: ['cefrLevel', 'headword'],
      where: {
        and: [
          { lifecycleStatus: { equals: 'active' } },
          { cefrLevel: { in: ['A1', 'A2'] } },
        ],
      },
    })
  })

  test('queries every active published word unpaginated for the lemma index', async () => {
    findPublished.mockResolvedValueOnce({ docs: [{ id: 1, slug: 'essen' }] })

    await expect(
      new WordRepository().findAllPublishedActive(),
    ).resolves.toEqual([{ id: 1, slug: 'essen' }])
    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      select: lightWordFields,
      pagination: false,
      sort: ['headword', 'slug'],
      where: { lifecycleStatus: { equals: 'active' } },
    })
  })

  test('queries one active published word by exact slug at depth zero', async () => {
    findPublished.mockResolvedValueOnce({ docs: [{ id: 7, slug: 'machen' }] })

    await expect(
      new WordRepository().findPublishedBySlug('machen'),
    ).resolves.toMatchObject({ id: 7, slug: 'machen' })
    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      limit: 1,
      where: {
        and: [
          { slug: { equals: 'machen' } },
          { lifecycleStatus: { equals: 'active' } },
        ],
      },
    })
  })

  test('queries active published related IDs without populating relationships', async () => {
    await new WordRepository().findPublishedByIDs([9, 4])

    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      select: lightWordFields,
      limit: 2,
      where: {
        and: [
          { id: { in: [9, 4] } },
          { lifecycleStatus: { equals: 'active' } },
        ],
      },
    })
  })

  test('does not query Payload for an empty related-ID list', async () => {
    await expect(new WordRepository().findPublishedByIDs([])).resolves.toEqual(
      [],
    )
    expect(findPublished).not.toHaveBeenCalled()
  })

  test('composes a paginated active browse query with every filter', async () => {
    await new WordRepository().findPublishedPage({
      cefrLevel: 'A2',
      page: 2,
      topicId: 17,
      wordType: 'noun',
    })

    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      select: lightWordFields,
      limit: 6,
      page: 2,
      sort: ['rank', 'headword', 'slug'],
      where: {
        and: [
          { lifecycleStatus: { equals: 'active' } },
          { cefrLevel: { equals: 'A2' } },
          { wordType: { equals: 'noun' } },
          { topicTags: { equals: 17 } },
        ],
      },
    })
  })

  test('keeps the unfiltered browse query published, active, stable and in rank order', async () => {
    await new WordRepository().findPublishedPage({ page: 1 })

    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      select: lightWordFields,
      limit: 6,
      page: 1,
      sort: ['rank', 'headword', 'slug'],
      where: {
        and: [{ lifecycleStatus: { equals: 'active' } }],
      },
    })
  })
})
