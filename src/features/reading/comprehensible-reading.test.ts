import type { Batch, ReadingSentence } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { ReadingService } from './service'

const linkedWords: SentenceWord[] = [
  { headword: 'ich', id: 3, linkable: true, slug: 'ich' },
  { headword: 'mir', id: 40, linkable: true, slug: 'mir' },
  { headword: 'das Buch', id: 500, linkable: true, slug: 'das-buch' },
  { headword: 'schenken', id: 950, linkable: true, slug: 'schenken' },
  { headword: 'die Tante', id: 960, linkable: true, slug: 'die-tante' },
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

// Two unknown words for a learner who knows ich and mir: Tante, schenken.
const aunt = sentence({
  germanSentence: 'Die Tante schenkte mir.',
  order: 0,
  tokenLinks: [
    { end: 3, start: 0, word: null },
    { end: 9, start: 4, word: 960 },
    { end: 18, start: 10, word: 950 },
    { end: 22, start: 19, word: 40 },
  ],
})
// One unknown list word (schenken): comprehensible, schenken is the new word.
const gift = sentence({
  germanSentence: 'Ich schenkte mir.',
  order: 1,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 12, start: 4, word: 950 },
    { end: 16, start: 13, word: 40 },
  ],
})
// Every word known.
const me = sentence({
  germanSentence: 'Ich, mir.',
  order: 2,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 8, start: 5, word: 40 },
  ],
})
// One unknown word (schenken) and a word the list lacks: not comprehensible, 2 unknown.
const book = sentence({
  germanSentence: 'Ich schenkte Bücher.',
  order: 3,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 12, start: 4, word: 950 },
    { end: 19, start: 13, word: null },
  ],
})
const vulgar = sentence({
  germanSentence: 'Scheiß, mir.',
  order: 4,
  tokenLinks: [
    { end: 6, start: 0, word: 7000 },
    { end: 11, start: 8, word: 40 },
  ],
})

const known = new Set([3, 40])

function service(sentences = [aunt, gift, me, book, vulgar]) {
  return new ReadingService(
    { findPublishedByBatch: async (batch) => sentences.filter((entry) => entry.batch === batch) },
    { findByNumber: async (number) => ({ batch: number, id: number }) as Batch },
    { findByIDs: async (ids) => linkedWords.filter((word) => ids.includes(word.id)) },
  )
}

const order = (page: Awaited<ReturnType<ReadingService['getReadingPage']>>) =>
  page?.sentences.map((entry) => entry.germanSentence)

describe('the reading page with comprehensible input on', () => {
  test('comprehensible sentences first, then by unknown words; the new word highlighted, unknown words marked', async () => {
    const page = await service().getReadingPage('10', { hideVulgarAndOffensiveWords: false }, { findRead: null, knownWords: known })

    expect(order(page)).toEqual([
      'Ich schenkte mir.',
      'Ich, mir.',
      'Scheiß, mir.',
      'Ich schenkte Bücher.',
      'Die Tante schenkte mir.',
    ])
    expect(page?.sentences.map((entry) => entry.comprehension)).toEqual([
      { comprehensible: true, unknownWords: 0 },
      { comprehensible: true, unknownWords: 0 },
      // Scheiß is the one unknown word, and a list word: the new word.
      { comprehensible: true, unknownWords: 0 },
      { comprehensible: false, unknownWords: 2 },
      { comprehensible: false, unknownWords: 3 },
    ])
    expect(page?.sentences[0].segments).toEqual([
      { headword: 'ich', slug: 'ich', text: 'Ich' },
      { text: ' ' },
      { headword: 'schenken', mark: 'new-word', slug: 'schenken', text: 'schenkte' },
      { text: ' ' },
      { headword: 'mir', slug: 'mir', text: 'mir' },
      { text: '.' },
    ])
    expect(page?.sentences[3].segments).toEqual([
      { headword: 'ich', slug: 'ich', text: 'Ich' },
      { text: ' ' },
      { headword: 'schenken', mark: 'unknown', slug: 'schenken', text: 'schenkte' },
      { text: ' ' },
      { mark: 'unknown', text: 'Bücher' },
      { text: '.' },
    ])
    expect(page).toMatchObject({ comprehensibleInput: true, learner: false, readCount: null })
  })

  test('hidden sentences stay hidden', async () => {
    const page = await service().getReadingPage('10', { hideVulgarAndOffensiveWords: true }, { findRead: null, knownWords: known })

    expect(order(page)).not.toContain('Scheiß, mir.')
    expect(page?.hidden).toBe(1)
  })

  test("a learner's read sentences go after the unread ones of their group; the page counts them", async () => {
    const findRead = vi.fn(async (ids: number[]) => ids.filter((id) => [gift.id, aunt.id].includes(id)))
    const page = await service().getReadingPage('10', { hideVulgarAndOffensiveWords: true }, { findRead, knownWords: known })

    expect(order(page)).toEqual(['Ich, mir.', 'Ich schenkte mir.', 'Ich schenkte Bücher.', 'Die Tante schenkte mir.'])
    expect(page?.sentences.map((entry) => entry.read)).toEqual([false, true, false, true])
    expect(page).toMatchObject({ learner: true, readCount: 2 })
    // One read for the batch's sentences.
    expect(findRead).toHaveBeenCalledTimes(1)
    expect(findRead.mock.calls[0][0].sort((a, b) => a - b)).toEqual([aunt.id, gift.id, me.id, book.id, vulgar.id])
  })
})

describe('the reading page with comprehensible input off', () => {
  test("a learner gets Wörter's order without marks, each sentence with its read state (the toggle is independent)", async () => {
    const findRead = vi.fn(async () => [gift.id])
    const page = await service().getReadingPage('10', { hideVulgarAndOffensiveWords: false }, { findRead, knownWords: null })

    expect(order(page)).toEqual([
      'Die Tante schenkte mir.',
      'Ich schenkte mir.',
      'Ich, mir.',
      'Ich schenkte Bücher.',
      'Scheiß, mir.',
    ])
    expect(page?.sentences.map((entry) => entry.read)).toEqual([false, true, false, false, false])
    expect(page).toMatchObject({ comprehensibleInput: false, learner: true, readCount: null })
    for (const entry of page?.sentences ?? []) {
      expect(entry).not.toHaveProperty('comprehension')
      for (const segment of entry.segments) expect(segment).not.toHaveProperty('mark')
    }
  })

  test('a visitor gets the plain view and no read state', async () => {
    const page = await service().getReadingPage('10')

    expect(page).toMatchObject({ comprehensibleInput: false, learner: false, readCount: null })
    for (const entry of page?.sentences ?? []) expect(entry).not.toHaveProperty('read')
  })
})
