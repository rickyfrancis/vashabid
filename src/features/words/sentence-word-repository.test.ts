import { describe, expect, test, vi } from 'vitest'

import { SentenceWordRepository, type StoredSentenceWord } from './sentence-word-repository'

const stored: StoredSentenceWord[] = [
  { _status: 'published', headword: 'gehen', id: 34, lifecycleStatus: 'active', slug: 'gehen' },
  { _status: 'published', headword: 'der Mist', id: 7002, lifecycleStatus: 'archived', slug: 'der-mist', usageLabels: ['vulgar'] },
  {
    _status: 'draft',
    headword: 'der Scheiß',
    id: 7000,
    lifecycleStatus: 'active',
    meanings: [{ usageLabels: ['vulgar'] }],
    slug: 'der-scheiss',
  },
]

describe('the words a page’s sentences link to', () => {
  test('every one is read for its labels; only a published, active word is a link', async () => {
    const findWords = vi.fn(async (ids: number[]) => stored.filter((word) => ids.includes(word.id)))

    const words = await new SentenceWordRepository(findWords).findByIDs([34, 7002, 7000])

    expect(findWords).toHaveBeenCalledWith([34, 7002, 7000])
    expect(words).toEqual([
      { headword: 'gehen', id: 34, linkable: true, meanings: undefined, slug: 'gehen', usageLabels: undefined },
      // Archived or never published: its labels still hide a sentence, its headword and page are not shown.
      { headword: '', id: 7002, linkable: false, meanings: undefined, slug: '', usageLabels: ['vulgar'] },
      { headword: '', id: 7000, linkable: false, meanings: [{ usageLabels: ['vulgar'] }], slug: '', usageLabels: undefined },
    ])
  })

  test('no ids, no query', async () => {
    const findWords = vi.fn()

    expect(await new SentenceWordRepository(findWords).findByIDs([])).toEqual([])
    expect(findWords).not.toHaveBeenCalled()
  })
})
