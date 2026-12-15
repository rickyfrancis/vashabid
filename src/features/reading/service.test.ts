import type { Batch, ReadingSentence } from '@payload-types'
import { describe, expect, test } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { ReadingService } from './service'

/** The words the sentences link to, as the sentence word repository reads them. */
const linkedWords: SentenceWord[] = [
  { headword: 'ich', id: 3, linkable: true, slug: 'ich' },
  { headword: 'mir', id: 40, linkable: true, slug: 'mir' },
  { headword: 'schenken', id: 950, linkable: true, slug: 'schenken' },
  // Archived: its tokens stay plain text.
  { headword: '', id: 960, linkable: false, slug: '' },
  { headword: 'der Scheiß', id: 7000, linkable: true, meanings: [{ usageLabels: ['vulgar'] }], slug: 'der-scheiss' },
]

let nextID = 1
function sentence(overrides: Partial<ReadingSentence>): ReadingSentence {
  return {
    _status: 'published',
    batch: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
    germanSentence: 'Ich schenkte mir ein Buch.',
    id: nextID++,
    kind: 'learner-sentence',
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const gift = sentence({
  english: { translation: 'I gave myself a book.' },
  order: 0,
  recordingAttributionUrl: 'https://tatoeba.org/deu/user/profile/driini',
  recordingLicense: 'CC BY-NC 4.0',
  recordingSpeaker: 'driini',
  recordingUrl: 'https://tatoeba.org/audio/download/4751887',
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 12, start: 4, word: 950 },
    { end: 16, start: 13, word: 40 },
    { end: 20, start: 17, word: null },
  ],
})
const aunt = sentence({
  germanSentence: 'Die Tante schenkte mir nichts.',
  kind: 'film-tv-line',
  order: 1,
  tokenLinks: [
    { end: 9, start: 4, word: 960 },
    { end: 18, start: 10, word: 950 },
  ],
})
const vulgar = sentence({
  germanSentence: 'Scheiß, ich schenkte mir nichts.',
  order: 2,
  tokenLinks: [
    { end: 6, start: 0, word: 7000 },
    { end: 11, start: 8, word: 3 },
  ],
})

const batch10 = { batch: 10, id: 10 } as Batch

function service({
  batches = [batch10],
  sentences = [vulgar, aunt, gift],
}: { batches?: Batch[]; sentences?: ReadingSentence[] } = {}) {
  const reads: number[][] = []
  return {
    reads,
    service: new ReadingService(
      { findPublishedByBatch: async (batch) => sentences.filter((entry) => entry.batch === batch) },
      { findByNumber: async (number) => batches.find((entry) => entry.batch === number) ?? null },
      {
        findByIDs: async (ids) => {
          reads.push(ids)
          return linkedWords.filter((word) => ids.includes(word.id))
        },
      },
    ),
  }
}

describe("a batch's reading page", () => {
  test("lists the batch's sentences in Wörter's order, with translation, kind and recording", async () => {
    const page = await service().service.getReadingPage('10')

    expect(page).toMatchObject({ batch: 10, batchListed: true, hidden: 0 })
    expect(page?.sentences.map((entry) => entry.germanSentence)).toEqual([
      'Ich schenkte mir ein Buch.',
      'Die Tante schenkte mir nichts.',
      'Scheiß, ich schenkte mir nichts.',
    ])
    expect(page?.sentences[0]).toMatchObject({
      englishTranslation: 'I gave myself a book.',
      kind: 'learner-sentence',
      // Its license requires the credit wherever the recording plays (#54).
      recordingCredit: {
        license: 'CC BY-NC 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        speaker: 'driini',
        speakerUrl: 'https://tatoeba.org/deu/user/profile/driini',
      },
      recordingUrl: 'https://tatoeba.org/audio/download/4751887',
    })
    expect(page?.sentences[1]).toMatchObject({
      englishTranslation: null,
      kind: 'film-tv-line',
      recordingCredit: null,
      recordingUrl: null,
    })
  })

  test('each linked word is a link to its word page; an unlinked or archived word is plain text', async () => {
    const { reads, service: reading } = service()
    const page = await reading.getReadingPage('10')

    expect(page?.sentences[0].segments).toEqual([
      { headword: 'ich', slug: 'ich', text: 'Ich' },
      { text: ' ' },
      { headword: 'schenken', slug: 'schenken', text: 'schenkte' },
      { text: ' ' },
      { headword: 'mir', slug: 'mir', text: 'mir' },
      { text: ' ein Buch.' },
    ])
    expect(page?.sentences[1].segments).toEqual([
      { text: 'Die Tante ' },
      { headword: 'schenken', slug: 'schenken', text: 'schenkte' },
      { text: ' mir nichts.' },
    ])
    // The page's linked words in one read.
    expect(reads).toHaveLength(1)
  })

  test('with "hide vulgar and offensive words" on, a sentence with such a word is hidden and counted', async () => {
    const page = await service().service.getReadingPage('10', { hideVulgarAndOffensiveWords: true })

    expect(page?.sentences.map((entry) => entry.germanSentence)).toEqual([
      'Ich schenkte mir ein Buch.',
      'Die Tante schenkte mir nichts.',
    ])
    expect(page?.hidden).toBe(1)
  })

  test('a batch with sentences but not in the batch list (a seed fixture) still has its reading page', async () => {
    const page = await service({ batches: [] }).service.getReadingPage('10')

    expect(page).toMatchObject({ batch: 10, batchListed: false })
    expect(page?.sentences).toHaveLength(3)
  })

  test('a listed batch without sentences has an empty reading page', async () => {
    const page = await service({ sentences: [] }).service.getReadingPage('10')

    expect(page).toMatchObject({ batch: 10, batchListed: true, hidden: 0, sentences: [] })
  })

  test('no page for a batch with neither, or for a number that is no batch number', async () => {
    const { service: reading } = service()
    for (const param of ['11', '0', '01', 'ten', '-1']) {
      expect(await reading.getReadingPage(param)).toBeNull()
    }
  })
})
