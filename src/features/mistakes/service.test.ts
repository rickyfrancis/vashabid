import type { GrammarMistake, LearnerError } from '@payload-types'
import { describe, expect, test } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import type { MistakeRepositoryPort } from './repository'
import { MistakeService } from './service'

const PRONOUNS = 3
const PLURAL = 4
const SCHON = 57
const SCHOEN = 120
const FAST = 354
const FASSEN = 731

let nextID = 1
function mistake(overrides: Partial<GrammarMistake>): GrammarMistake {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    id: nextID++,
    learnerRelevant: true,
    lifecycleStatus: 'active',
    relevance: 'learner',
    source: 'languagetool',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const esForMasculine = mistake({
  correct: 'Ich finde den Tisch schön. Er ist neu.',
  correction: 'Er',
  englishMessage: "er, sie, es follow the noun's grammatical gender.",
  title: 'es for a masculine thing',
  topic: PRONOUNS,
  wrong: 'Ich finde den Tisch schön. [Es] ist neu.',
})
const politeSie = mistake({
  correction: 'Sie',
  englishMessage: 'The polite Sie is always capitalised.',
  topic: PRONOUNS,
  wrong: 'Frau Weber, haben [sie] morgen Zeit?',
})
const ganzSchoen = mistake({
  correction: 'schön',
  englishMessage: 'In the set phrase ganz schön the word is schön, with the umlaut.',
  relevance: 'vocabulary',
  words: { confused: [SCHON], right: [SCHOEN] },
  wrong: 'Das ist ganz [schon] teuer.',
})
const schonSehrTeuer = mistake({
  correction: 'schon',
  englishMessage: 'schon (already, quite) and schön (beautiful, nice) differ only by the umlaut.',
  relevance: 'vocabulary',
  words: { confused: [SCHOEN], right: [SCHON] },
  wrong: 'Das ist [schön] sehr teuer.',
})
const schoeneNacht = mistake({
  correction: 'schöne',
  englishMessage: 'schon (already, quite) and schön (beautiful, nice) differ only by the umlaut.',
  relevance: 'vocabulary',
  words: { confused: [], right: [SCHOEN] },
  wrong: 'Ich wünsche Ihnen eine [schone] Nacht.',
})
const notLearnerRelevant = mistake({
  learnerRelevant: false,
  relevance: 'idiom',
  words: { confused: [], right: [SCHOEN] },
  wrong: 'Ich habe kreuz und [queer] gesucht.',
})
const fasstFast = mistake({
  correction: 'fast',
  englishMessage: 'fast (almost) has one s.',
  words: { confused: [FASSEN], right: [FAST] },
  wrong: 'Da hätte er [fasst] einen Infarkt bekommen.',
})

const wrongEnding: LearnerError = {
  _status: 'published',
  createdAt: '2026-01-01T00:00:00.000Z',
  description: 'Wrong ending: an existing form in the wrong case, gender or number',
  errorType: 'G_Morphol_Wrong',
  examples: [
    { correctedSentence: 'Es gibt viele Grünanlagen.', learnerSentence: 'Es gibt viele [Grünanlage].', level: 'B2', topic: PLURAL },
    { correctedSentence: 'Ich habe zwei Brüder.', learnerSentence: 'Ich habe zwei [Bruder].', level: 'A1', topic: PLURAL },
    { correctedSentence: 'Kannst du mich anrufen?', learnerSentence: 'Kannst du [mir] anrufen?', level: 'B2', topic: 9 },
  ],
  id: 1,
  levels: [
    { errors: 137, level: 'A1', per100Words: 6.19, texts: 57, words: 2212 },
    { errors: 1334, level: 'B2', per100Words: 2.06, texts: 293, words: 64694 },
  ],
  lifecycleStatus: 'active',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const inexistent: LearnerError = {
  ...wrongEnding,
  description: "Forms that don't exist (*ein blaus Himmel, *er gehte)",
  errorType: 'G_Inflect_Inexist',
  examples: [{ correctedSentence: 'Danke für deine Glückwünsche.', learnerSentence: 'Danke für deine [Glückwunsche].', level: 'B2', topic: PLURAL }],
  id: 2,
  levels: [{ errors: 154, level: 'B2', per100Words: 0.24, texts: 293, words: 64694 }],
}

const words: SentenceWord[] = [
  { headword: 'schon', id: SCHON, linkable: true, slug: 'schon' },
  { headword: 'schön', id: SCHOEN, linkable: true, slug: 'schoen' },
  { headword: 'fast', id: FAST, linkable: true, slug: 'fast' },
  { headword: '', id: FASSEN, linkable: false, slug: '' },
]

/** In-memory mistakes and learner errors, read as the repository reads them: published, active. */
function repository(): MistakeRepositoryPort {
  const mistakes = [esForMasculine, politeSie, ganzSchoen, schonSehrTeuer, schoeneNacht, notLearnerRelevant, fasstFast]
  return {
    findTopicBySlug: async (slug) =>
      ({ 'personal-pronouns': PRONOUNS, 'noun-plural': PLURAL, nominative: 5 })[slug] ?? null,
    findTopicLearnerErrors: async (topicID) =>
      [wrongEnding, inexistent].filter((error) =>
        (error.examples ?? []).some((example) => example.topic === topicID),
      ),
    findTopicMistakes: async (topicID) =>
      mistakes.filter((entry) => entry.topic === topicID && entry.learnerRelevant),
    findWordBySlug: async (slug) => words.find((word) => word.slug === slug && word.linkable) ?? null,
    findWordMistakes: async (wordID) =>
      mistakes.filter((entry) => [...(entry.words?.right ?? []), ...(entry.words?.confused ?? [])].includes(wordID)),
  }
}

function service() {
  return new MistakeService(repository(), { findByIDs: async (ids) => words.filter((word) => ids.includes(word.id)) })
}

const part = (text: string, marked = false) => ({ marked, text })

describe('MistakeService: a topic page’s common mistakes and real learner errors', () => {
  test("the topic's learner-relevant mistakes, the wrong part marked, with the correction and English message", async () => {
    const traps = await service().getTopicTraps('personal-pronouns')

    expect(traps?.mistakes).toEqual([
      {
        correct: 'Ich finde den Tisch schön. Er ist neu.',
        correction: 'Er',
        englishMessage: "er, sie, es follow the noun's grammatical gender.",
        id: esForMasculine.id,
        wrong: [part('Ich finde den Tisch schön. '), part('Es', true), part(' ist neu.')],
      },
      {
        correct: null,
        correction: 'Sie',
        englishMessage: 'The polite Sie is always capitalised.',
        id: politeSie.id,
        wrong: [part('Frau Weber, haben '), part('sie', true), part(' morgen Zeit?')],
      },
    ])
    expect(traps?.learnerErrors).toEqual([])
  })

  test("the learner sentences labelled with the topic, by CEFR level, with their error type's rate at that level", async () => {
    const traps = await service().getTopicTraps('noun-plural')

    expect(traps?.mistakes).toEqual([])
    expect(traps?.learnerErrors).toEqual([
      {
        examples: [
          {
            corrected: 'Ich habe zwei Brüder.',
            errorType: 'Wrong ending: an existing form in the wrong case, gender or number',
            learner: [part('Ich habe zwei '), part('Bruder', true), part('.')],
            per100Words: 6.19,
          },
        ],
        level: 'A1',
      },
      {
        examples: [
          {
            corrected: 'Es gibt viele Grünanlagen.',
            errorType: 'Wrong ending: an existing form in the wrong case, gender or number',
            learner: [part('Es gibt viele '), part('Grünanlage', true), part('.')],
            per100Words: 2.06,
          },
          {
            corrected: 'Danke für deine Glückwünsche.',
            errorType: "Forms that don't exist (*ein blaus Himmel, *er gehte)",
            learner: [part('Danke für deine '), part('Glückwunsche', true), part('.')],
            per100Words: 0.24,
          },
        ],
        level: 'B2',
      },
    ])
  })

  test('a topic with neither has empty lists; an unknown topic has none', async () => {
    expect(await service().getTopicTraps('nominative')).toEqual({ learnerErrors: [], mistakes: [] })
    expect(await service().getTopicTraps('dual')).toBeNull()
  })
})

describe('MistakeService: confusable words on a word page', () => {
  test('schön lists its mistakes grouped by the other word, linked, and those with no other word last', async () => {
    const confusables = await service().getWordConfusables('schoen')

    expect(confusables).toEqual({
      groups: [
        {
          mistakes: [
            expect.objectContaining({ correction: 'schön', englishMessage: ganzSchoen.englishMessage, id: ganzSchoen.id }),
            expect.objectContaining({ correction: 'schon', id: schonSehrTeuer.id }),
          ],
          words: [{ headword: 'schon', slug: 'schon' }],
        },
        {
          // Word-specific, so shown whether learner-relevant or not.
          mistakes: [
            expect.objectContaining({ id: schoeneNacht.id, wrong: [part('Ich wünsche Ihnen eine '), part('schone', true), part(' Nacht.')] }),
            expect.objectContaining({ id: notLearnerRelevant.id }),
          ],
          words: [],
        },
      ],
      headword: 'schön',
    })
  })

  test('schon links back to schön', async () => {
    const confusables = await service().getWordConfusables('schon')

    expect(confusables?.groups).toEqual([
      { mistakes: [expect.objectContaining({ id: ganzSchoen.id }), expect.objectContaining({ id: schonSehrTeuer.id })], words: [{ headword: 'schön', slug: 'schoen' }] },
    ])
  })

  test('another word without a page (archived) is not linked', async () => {
    expect((await service().getWordConfusables('fast'))?.groups).toEqual([
      { mistakes: [expect.objectContaining({ id: fasstFast.id })], words: [] },
    ])
  })

  test('an unknown word has none', async () => {
    expect(await service().getWordConfusables('schoenheit')).toBeNull()
  })
})
