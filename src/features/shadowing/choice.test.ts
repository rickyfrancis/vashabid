import { describe, expect, test } from 'vitest'

import { chooseSentences, type RecordedSentence, type Shadower } from './choice'

const ICH = 1
const BIN = 2
const MUEDE = 300
const SATT = 301

let nextId = 1
function sentence(germanSentence: string, words: (null | number)[], overrides: Partial<RecordedSentence> = {}): RecordedSentence {
  const id = nextId++
  return {
    batch: 1,
    germanSentence,
    id,
    order: id,
    ownWord: null,
    rank: 1,
    source: 'example',
    tokens: words.map((word) => ({ end: 0, start: 0, word })),
    ...overrides,
  }
}

const learner = (overrides: Partial<Shadower> = {}): Shadower => ({
  currentBatch: 3,
  kind: 'learner',
  knownWords: new Set([ICH, BIN]),
  lastShadowed: new Map(),
  sortsByComprehension: false,
  ...overrides,
})

const visitor = (currentBatch: number): Shadower => ({
  currentBatch,
  kind: 'visitor',
  knownWords: new Set(),
  lastShadowed: new Map(),
  sortsByComprehension: false,
})

const texts = (sentences: readonly RecordedSentence[]) => sentences.map(({ germanSentence }) => germanSentence)
const choose = (from: RecordedSentence[], who: Shadower, options: Parameters<typeof chooseSentences>[2] = {}) =>
  texts(chooseSentences(from, who, options).sentences)

describe("a learner's sentences", () => {
  test('are those of their current batch, comprehensible or not, then the others they can understand', () => {
    const sentences = [
      sentence('Ich bin.', [ICH, BIN], { batch: 1 }),
      sentence('Zu schwer für mich.', [null, null, MUEDE], { batch: 1 }),
      sentence('Ich bin müde und satt.', [ICH, BIN, MUEDE, SATT], { batch: 3 }),
      // One new word: comprehensible, also from a later batch or a grammar topic, which has none.
      sentence('Ich bin müde.', [ICH, BIN, MUEDE], { batch: 5 }),
      sentence('Bin ich?', [ICH, BIN], { batch: null }),
      // Without token links nobody can say.
      sentence('Ohne Wörter.', [], { batch: 2 }),
    ]

    expect(choose(sentences, learner())).toEqual(['Ich bin müde und satt.', 'Ich bin.', 'Ich bin müde.', 'Bin ich?'])
  })

  test('come in the order of the words, and the comprehensible ones first with comprehensible input on', () => {
    const sentences = [
      sentence('Dritter.', [ICH], { batch: 3, order: 0, rank: 250 }),
      sentence('Zweiter.', [ICH], { batch: 3, order: 1, rank: 201 }),
      sentence('Erster.', [MUEDE, SATT], { batch: 3, order: 0, rank: 201 }),
    ]
    expect(choose(sentences, learner())).toEqual(['Erster.', 'Zweiter.', 'Dritter.'])
    expect(choose(sentences, learner({ sortsByComprehension: true }))).toEqual(['Zweiter.', 'Dritter.', 'Erster.'])
  })

  test('of the batch and of the others each begin with new ones; those shadowed already follow, the longest ago first', () => {
    const sentences = [
      sentence('Gestern.', [ICH], { batch: 3 }),
      sentence('Vor einer Woche.', [ICH], { batch: 3 }),
      sentence('Neu.', [ICH], { batch: 3 }),
      sentence('Auch gestern.', [ICH], { batch: 2 }),
      sentence('Neu, aus Batch 1.', [ICH], { batch: 1 }),
    ]
    const lastShadowed = new Map([
      ['Gestern.', '2026-12-16'],
      ['Auch gestern.', '2026-12-16'],
      ['Vor einer Woche.', '2026-12-10'],
    ])
    expect(choose(sentences, learner({ lastShadowed }))).toEqual([
      'Neu.',
      'Vor einer Woche.',
      'Gestern.',
      'Neu, aus Batch 1.',
      'Auch gestern.',
    ])
  })

  test('are only the comprehensible ones when every batch is in their vocabulary', () => {
    const sentences = [sentence('Ich bin.', [ICH, BIN]), sentence('Schwer.', [null, null])]
    expect(choose(sentences, learner({ currentBatch: null }))).toEqual(['Ich bin.'])
  })
})

test("a visitor's sentences are those of batches 1 to their current one, the current one's first", () => {
  const sentences = [
    sentence('Eins.', [ICH], { batch: 1 }),
    sentence('Zwei.', [null], { batch: 2 }),
    sentence('Drei.', [ICH], { batch: 3 }),
    sentence('Ohne Batch.', [ICH], { batch: null }),
  ]
  expect(choose(sentences, visitor(2))).toEqual(['Zwei.', 'Eins.'])
})

describe('a session', () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => sentence(`Satz ${index + 1}.`, [ICH]))

  test('has ten sentences, and says whether there are more', () => {
    const first = chooseSentences(many(11), visitor(1))
    expect(first.sentences).toHaveLength(10)
    expect(first.more).toBe(true)
    expect(chooseSentences(many(10), visitor(1)).more).toBe(false)
  })

  test('goes on with sentences that were not in it yet', () => {
    const sentences = many(12)
    const first = chooseSentences(sentences, visitor(1))
    const second = chooseSentences(sentences, visitor(1), { seen: first.sentences.map(({ id, source }) => `${source}-${id}`) })
    expect(texts(second.sentences)).toEqual(['Satz 11.', 'Satz 12.'])
    expect(second.more).toBe(false)
  })

  test('has the same German sentence once, also under two words or as an example and a reading sentence', () => {
    const sentences = [
      sentence('Das ist  schön.', [ICH]),
      sentence(' Das ist schön. ', [ICH], { source: 'reading' }),
      sentence('Das ist scho\u0308n.', [ICH]),
      sentence('Das ist schön!', [ICH]),
    ]
    expect(choose(sentences, visitor(1))).toEqual(['Das ist  schön.', 'Das ist schön!'])
    // Seen once, it does not come back as its double.
    expect(choose(sentences, visitor(1), { seen: [`reading-${sentences[1].id}`] })).toEqual(['Das ist schön!'])
  })

  test('begins with the sentence the learner asked for, whatever its batch, and does not repeat it', () => {
    const asked = sentence('Viel später.', [null, null], { batch: 90 })
    const double = sentence('Viel später.', [ICH], { batch: 1 })
    const sentences = [sentence('Eins.', [ICH]), double, asked]
    const chosen = chooseSentences(sentences, visitor(1), { asked: `example-${asked.id}` }).sentences
    expect(texts(chosen)).toEqual(['Viel später.', 'Eins.'])
    expect(chosen[0].id).toBe(asked.id)
  })

  test('is the usual one when the sentence asked for is not there', () => {
    for (const asked of ['example-999999', 'reading-1', 'nonsense', '']) {
      expect(choose(many(2), visitor(1), { asked })).toHaveLength(2)
    }
  })
})

describe('"hide vulgar and offensive words"', () => {
  test('leaves out a sentence with such a word or under one, also when the learner asks for it', () => {
    const hiddenWords = new Set([SATT])
    const inside = sentence('Ich bin satt.', [ICH, BIN, SATT])
    const under = sentence('Ich bin.', [ICH, BIN], { ownWord: SATT })
    const sentences = [inside, under, sentence('Bin ich?', [BIN, ICH])]
    expect(choose(sentences, visitor(1), { asked: `example-${inside.id}`, hiddenWords })).toEqual(['Bin ich?'])
    expect(choose(sentences, visitor(1))).toHaveLength(3)
  })
})
