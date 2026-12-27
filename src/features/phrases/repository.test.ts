import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { PhraseRepository, PhraseWordRepository } from './repository'

const active = { lifecycleStatus: { equals: 'active' } }

describe('PhraseRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ id: 5, slug: 'es-gibt' }], totalDocs: 1 })
  })

  test('a page of active phrases in Wörter’s frequency order, the cards’ fields only', async () => {
    await new PhraseRepository().findPublishedPage({ limit: 50, page: 2 })

    expect(findPublished).toHaveBeenCalledWith('phrases', {
      depth: 0,
      limit: 50,
      page: 2,
      select: {
        // The Bangla meaning with its review, which the read gate has to see (#43).
        bangla: { meaning: true },
        english: true,
        phrase: true,
        review: { banglaReviewed: true },
        slug: true,
        type: true,
        usageLabels: true,
      },
      sort: ['measures.sort', 'id'],
      where: { and: [active] },
    })
  })

  test("a word's phrases: one query on the phrase's words (indexed)", async () => {
    await new PhraseRepository().findPublishedPage({ limit: 10, page: 1, wordID: 145 })

    expect(findPublished).toHaveBeenCalledWith(
      'phrases',
      expect.objectContaining({ where: { and: [active, { 'words.word': { equals: 145 } }] } }),
    )
  })

  test('a phrase by its slug, and a slug by the phrase text', async () => {
    const phrases = new PhraseRepository()

    await expect(phrases.findPublishedBySlug('es-gibt')).resolves.toEqual({ id: 5, slug: 'es-gibt' })
    await expect(phrases.findPublishedByPhrase('es gibt')).resolves.toMatchObject({ slug: 'es-gibt' })
    expect(findPublished).toHaveBeenNthCalledWith(
      1,
      'phrases',
      expect.objectContaining({ where: { and: [{ slug: { equals: 'es-gibt' } }, active] } }),
    )
    expect(findPublished).toHaveBeenNthCalledWith(
      2,
      'phrases',
      expect.objectContaining({ where: { and: [{ phrase: { equals: 'es gibt' } }, active] } }),
    )
  })
})

describe('PhraseWordRepository', () => {
  test("a word by its slug with its main phrase; a phrase's words through the sentence words", async () => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [{ headword: 'leid', id: 145, slug: 'leid' }] })
    const findByIDs = vi.fn().mockResolvedValue([])
    const words = new PhraseWordRepository(findPublished, { findByIDs })

    await expect(words.findPublishedBySlug('leid')).resolves.toEqual({ headword: 'leid', id: 145, slug: 'leid' })
    expect(findPublished).toHaveBeenCalledWith('words', {
      depth: 0,
      limit: 1,
      select: { headword: true, mainPhrase: true, slug: true },
      where: { and: [{ slug: { equals: 'leid' } }, active] },
    })
    await words.findByIDs([6, 40])
    expect(findByIDs).toHaveBeenCalledWith([6, 40])
  })
})
