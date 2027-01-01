import type { Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { WordService } from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'do' }, { meaning: 'make' }] },
    headword: 'machen',
    id: 41,
    importKey: 'machen|verb',
    lemma: 'machen',
    lifecycleStatus: 'active',
    slug: 'machen',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }
}

const machen = word({
  meanings: [
    {
      definitionGerman: ' tun, tätigen, handeln ',
      englishGloss: 'to do, perform',
      englishTerms: [{ id: 'r1', term: 'do' }, { id: 'r2', term: ' perform ' }],
      homograph: null,
      id: 'm1',
      meaningId: 'aaaaaaaaaaaaaaa1',
      qualifier: null,
      usageLabels: [],
    },
    {
      definitionGerman: 'koten oder urinieren',
      englishGloss: null,
      englishTerms: [],
      homograph: 2,
      id: 'm2',
      meaningId: 'aaaaaaaaaaaaaaa2',
      qualifier: 'of a child',
      usageLabels: ['euphemistic', 'colloquial'],
    },
    // An empty row an editor left behind is not shown.
    { definitionGerman: ' ', englishTerms: [], id: 'm3', meaningId: 'aaaaaaaaaaaaaaa3' },
  ],
  synonyms: [
    { flagged: false, id: 's1', kind: 'synonym', linkedWord: 'tun|verb', meaningId: 'aaaaaaaaaaaaaaa1', term: 'tun', usageLabels: [] },
    { flagged: false, id: 'w1', kind: 'synonym', linkedWord: 'machen|verb', meaningId: null, term: 'machen', usageLabels: [] },
    { flagged: true, id: 's2', kind: 'synonym', linkedWord: null, meaningId: 'aaaaaaaaaaaaaaa1', term: 'werkeln', usageLabels: ['colloquial'] },
    // A synonym of a meaning an editor removed counts as word-level, so it is not lost.
    { flagged: false, id: 'w2', kind: 'synonym', linkedWord: null, meaningId: 'deadbeefdeadbeef', term: 'ableisten', usageLabels: [] },
    // Word-level antonyms stay antonyms: one an editor added, one of a removed meaning.
    { flagged: false, id: 'w3', kind: 'antonym', linkedWord: null, meaningId: null, term: 'sein lassen', usageLabels: [] },
    { flagged: false, id: 'w4', kind: 'antonym', linkedWord: null, meaningId: 'deadbeefdeadbeef', term: 'verschießen', usageLabels: [] },
    { flagged: false, id: 's3', kind: 'antonym', linkedWord: 'unterlassen|verb', meaningId: 'aaaaaaaaaaaaaaa1', term: 'unterlassen', usageLabels: [] },
  ],
  topSynonyms: [
    { id: 't1', kind: 'synonym', linkedWord: 'tun|verb', term: 'tun', usageLabels: [] },
    { id: 't2', kind: 'synonym', linkedWord: null, term: 'fertigen', usageLabels: ['formal'] },
    { id: 't3', kind: 'antonym', linkedWord: 'unterlassen|verb', term: 'unterlassen', usageLabels: [] },
  ],
})

function serviceFor(found: Word, linked: Word[], topics: unknown[] = []) {
  const wordRepository = {
    findPublishedByIDs: vi.fn().mockResolvedValue([]),
    findPublishedBySlug: vi.fn().mockResolvedValue(found),
    findPublishedPage: vi.fn(),
  }
  const linkedWords = { findLinkedWords: vi.fn().mockResolvedValue(linked) }
  const service = new WordService(
    wordRepository,
    { findForBrowse: vi.fn().mockResolvedValue(topics) },
    { findPublishedByRelatedWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByKeyWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    linkedWords,
    { findPublishedByWordID: vi.fn().mockResolvedValue([]) },
  )
  return { linkedWords, service }
}

// tun is a published list word; unterlassen is not (outside the fixture, or archived).
const tun = word({ headword: 'tun', id: 49, importKey: 'tun|verb', lemma: 'tun', slug: 'tun' })

describe('word page: meanings', () => {
  test("lists the meanings in Wörter's order with their usage labels, definition, terms and gloss", async () => {
    const { service } = serviceFor(machen, [tun])

    const page = await service.getDetailPage('machen')

    expect(page?.meanings).toEqual([
      {
        antonyms: [{ flagged: false, slug: null, term: 'unterlassen', usageLabels: [] }],
        definitionGerman: 'tun, tätigen, handeln',
        englishGloss: 'to do, perform',
        englishTerms: ['do', 'perform'],
        homograph: null,
        meaningId: 'aaaaaaaaaaaaaaa1',
        qualifier: null,
        synonyms: [
          { flagged: false, slug: 'tun', term: 'tun', usageLabels: [] },
          { flagged: true, slug: null, term: 'werkeln', usageLabels: ['colloquial'] },
        ],
        topics: [],
        usageLabels: [],
      },
      {
        antonyms: [],
        definitionGerman: 'koten oder urinieren',
        englishGloss: null,
        englishTerms: [],
        homograph: 2,
        meaningId: 'aaaaaaaaaaaaaaa2',
        qualifier: 'of a child',
        synonyms: [],
        topics: [],
        usageLabels: ['euphemistic', 'colloquial'],
      },
    ])
  })

  test("names a meaning's topics that are published, in the topics' order, and leaves the word's own topics alone", async () => {
    const [first, ...others] = machen.meanings ?? []
    const { service } = serviceFor(
      word({ ...machen, meanings: [{ ...first, topicTags: [9, 7, 8] }, ...others], topicTags: [8] }),
      [],
      // 9 is archived or unpublished, so the repository does not return it.
      [
        { id: 8, name: 'Arbeit & Beruf', slug: 'arbeit-und-beruf' },
        { id: 7, name: 'Sport', slug: 'sport' },
      ],
    )

    const page = await service.getDetailPage('machen')

    expect(page?.meanings.map((meaning) => meaning.topics)).toEqual([
      [
        { name: 'Arbeit & Beruf', slug: 'arbeit-und-beruf' },
        { name: 'Sport', slug: 'sport' },
      ],
      [],
    ])
    expect(page?.topics).toEqual([{ name: 'Arbeit & Beruf', slug: 'arbeit-und-beruf' }])
  })

  test("links synonyms that are published list words and shows the others, and the word itself, as plain terms", async () => {
    const { linkedWords, service } = serviceFor(machen, [tun])

    const page = await service.getDetailPage('machen')

    expect(linkedWords.findLinkedWords).toHaveBeenCalledWith(['tun|verb', 'machen|verb', 'unterlassen|verb'])
    expect(page?.topSynonyms).toEqual({
      antonyms: [{ flagged: false, slug: null, term: 'unterlassen', usageLabels: [] }],
      synonyms: [
        { flagged: false, slug: 'tun', term: 'tun', usageLabels: [] },
        { flagged: false, slug: null, term: 'fertigen', usageLabels: ['formal'] },
      ],
    })
    expect(page?.wordSynonyms).toEqual({
      antonyms: [
        { flagged: false, slug: null, term: 'sein lassen', usageLabels: [] },
        { flagged: false, slug: null, term: 'verschießen', usageLabels: [] },
      ],
      synonyms: [
        { flagged: false, slug: null, term: 'machen', usageLabels: [] },
        { flagged: false, slug: null, term: 'ableisten', usageLabels: [] },
      ],
    })
  })

  test('a word without meanings has none, and looks up no list words', async () => {
    const { linkedWords, service } = serviceFor(word(), [])

    const page = await service.getDetailPage('machen')

    expect(page).toMatchObject({
      meanings: [],
      topSynonyms: { antonyms: [], synonyms: [] },
      wordSynonyms: { antonyms: [], synonyms: [] },
    })
    expect(linkedWords.findLinkedWords).not.toHaveBeenCalled()
  })
})
