import { beforeEach, describe, expect, test, vi } from 'vitest'

const { findPublished } = vi.hoisted(() => ({ findPublished: vi.fn() }))

vi.mock('@/lib/payload', () => ({ findPublished }))

import { GrammarRepository } from './repository'

describe('GrammarRepository', () => {
  beforeEach(() => {
    findPublished.mockReset()
    findPublished.mockResolvedValue({ docs: [] })
  })

  test('queries one published topic by exact slug at depth zero', async () => {
    findPublished.mockResolvedValueOnce({
      docs: [{ id: 3, slug: 'modalverben' }],
    })

    await expect(
      new GrammarRepository().findPublishedBySlug('modalverben'),
    ).resolves.toMatchObject({ id: 3, slug: 'modalverben' })
    expect(findPublished).toHaveBeenCalledWith('grammar-topics', {
      depth: 0,
      limit: 1,
      where: { slug: { equals: 'modalverben' } },
    })
  })

  test('returns null when no published topic matches the slug', async () => {
    await expect(
      new GrammarRepository().findPublishedBySlug('missing'),
    ).resolves.toBeNull()
  })

  test("lists every published topic's titles in learning order, without the explanations", async () => {
    await new GrammarRepository().findPublishedTitles()

    expect(findPublished).toHaveBeenCalledWith('grammar-topics', {
      depth: 0,
      pagination: false,
      select: { cefrLevel: true, englishTitle: true, name: true, slug: true },
      sort: ['order', 'slug'],
    })
  })

  test('looks up topics that reference a word without populating it', async () => {
    await new GrammarRepository().findPublishedByRelatedWordID(42)

    expect(findPublished).toHaveBeenCalledWith('grammar-topics', {
      depth: 0,
      pagination: false,
      sort: ['order', 'slug'],
      where: { relatedWords: { in: [42] } },
    })
  })

  test('lists every matching topic in learning order on one page, without the explanations', async () => {
    await new GrammarRepository().findPublishedForBrowse({})

    expect(findPublished).toHaveBeenCalledWith(
      'grammar-topics',
      expect.objectContaining({ depth: 0, pagination: false, sort: ['order', 'slug'] }),
    )
    const [, options] = findPublished.mock.calls[0]
    expect(options.where).toBeUndefined()
    expect(options.select).toMatchObject({ order: true, prerequisites: true, summary: true })
    expect(options.select).not.toHaveProperty('english')
  })

  test('combines CEFR and topic filters with AND semantics', async () => {
    await new GrammarRepository().findPublishedForBrowse({ cefrLevel: 'A2', topicId: 9 })

    expect(findPublished.mock.calls[0][1].where).toEqual({
      and: [{ cefrLevel: { equals: 'A2' } }, { topicTags: { equals: 9 } }],
    })
  })
})
