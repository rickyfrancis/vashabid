import { describe, expect, test } from 'vitest'

import type { FoundReadingSentences, WordReadingSentencesPort } from './word-reading-sentences-repository'
import { WordReadingSentencesService } from './word-reading-sentences-service'

const link = (slug: string, id: number) => ({
  _status: 'published' as const,
  headword: slug,
  id,
  lifecycleStatus: 'active' as const,
  slug,
})

/** "Ich sehe Hunde." with `Hund` (the page's word, 1) and `ich` (2), `sehe` (3) linked. */
const sentence = (id: number, germanSentence: string, batch: number, tokenLinks: { end: number; start: number; word: number }[]) => ({
  batch,
  english: { translation: `${germanSentence} (en)` },
  germanSentence,
  id,
  kind: 'learner-sentence' as const,
  recordingAttributionUrl: null,
  recordingLicense: null,
  recordingSpeaker: null,
  recordingUrl: null,
  tokenLinks,
})

const found: FoundReadingSentences = {
  sentences: [
    {
      ...sentence(10, 'Ich sehe Hunde.', 2, [
        { end: 3, start: 0, word: 2 },
        { end: 8, start: 4, word: 3 },
        { end: 14, start: 9, word: 1 },
      ]),
      recordingAttributionUrl: 'https://tatoeba.org/user/profile/wolf',
      recordingLicense: 'CC BY-NC 4.0',
      recordingSpeaker: 'wolf',
      recordingUrl: 'https://tatoeba.org/audio/download/1',
    },
    sentence(11, 'Ich, Hunde!', 4, [
      { end: 3, start: 0, word: 2 },
      { end: 10, start: 5, word: 1 },
    ]),
  ],
  wordId: 1,
  words: [link('hund', 1), link('ich', 2), link('sehen', 3)],
}

const repository = (result: FoundReadingSentences): WordReadingSentencesPort => ({
  findContaining: async () => result,
})

const query = { hideVulgarAndOffensiveWords: false, knownWords: null, shownSentences: [] }

describe('WordReadingSentencesService', () => {
  test("gives each sentence its batch, translation, recording with credit and word links; the page's word is not linked", async () => {
    const [first] = await new WordReadingSentencesService(repository(found)).forWord('hund', query)

    expect(first).toMatchObject({
      batch: 2,
      englishTranslation: 'Ich sehe Hunde. (en)',
      germanSentence: 'Ich sehe Hunde.',
      id: 10,
      recordingCredit: { license: 'CC BY-NC 4.0', speaker: 'wolf' },
      recordingUrl: 'https://tatoeba.org/audio/download/1',
    })
    expect(first.segments).toEqual([
      { headword: 'ich', slug: 'ich', text: 'Ich' },
      { text: ' ' },
      { headword: 'sehen', slug: 'sehen', text: 'sehe' },
      { text: ' ' },
      { current: true, text: 'Hunde' },
      { text: '.' },
    ])
    expect(first.comprehension).toBeUndefined()
  })

  test('gives none for a word in no reading sentence', async () => {
    const none = repository({ sentences: [], wordId: null, words: [] })
    await expect(new WordReadingSentencesService(none).forWord('nichts', query)).resolves.toEqual([])
  })
  test('with comprehensible input on, sorts and marks them as the examples are, the page’s word being learnt', async () => {
    // Knows `ich`: "Ich, Hunde!" is comprehensible, "Ich sehe Hunde." has the unknown `sehen`.
    const sentences = await new WordReadingSentencesService(repository(found)).forWord('hund', {
      ...query,
      knownWords: new Set([2]),
    })

    expect(sentences.map((entry) => [entry.id, entry.comprehension])).toEqual([
      [11, { comprehensible: true, unknownWords: 0 }],
      [10, { comprehensible: false, unknownWords: 1 }],
    ])
    expect(sentences[1].segments).toContainEqual({ headword: 'sehen', mark: 'unknown', slug: 'sehen', text: 'sehe' })
    expect(sentences[1].segments).toContainEqual({ current: true, mark: 'new-word', text: 'Hunde' })
  })
})
