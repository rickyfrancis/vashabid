// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterSenseRow,
  type WorterSynonymRow,
  type WorterWordRow,
} from './test-support/worter-database'

function without<T extends object>(value: T, ...keys: (keyof T)[]): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !keys.includes(key as keyof T)),
  ) as Partial<T>
}

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const machen: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'machen',
  english: '["do", "make"]',
  id: 41,
  lemma: 'machen',
  pos: 'verb',
  rank: 41,
}
const tun: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'tun',
  english: '["do"]',
  id: 49,
  lemma: 'tun',
  pos: 'verb',
  rank: 49,
}
const stift: WorterWordRow = {
  article: 'der',
  batch: 50,
  cefr: 'B1',
  display: 'der Stift',
  english: '["pen"]',
  gender: 'm',
  id: 4900,
  lemma: 'Stift',
  pos: 'noun',
  rank: 4900,
}

/** machen's first three senses as Wörter stores them (sort out of id order). */
const machenSenses: WorterSenseRow[] = [
  {
    definition_de: 'in einen bestimmten Zustand versetzen',
    english: '["make", "render"]',
    id: 334,
    sort: 1,
    source_sense: '1',
    word_id: 41,
  },
  {
    definition_de: 'tun, tätigen, handeln, ausführen, erledigen',
    english: '["do", "perform", "do"]',
    gloss_en: 'to do, perform, carry out (an action)',
    id: 333,
    sort: 0,
    source_sense: '4',
    usage: '[]',
    word_id: 41,
  },
  {
    definition_de: 'koten oder urinieren',
    id: 337,
    sort: 4,
    source_sense: '5',
    usage: '["euphemistic", "colloquial"]',
    word_id: 41,
  },
]

function meaningsOf(
  words: WorterWordRow[],
  senses: WorterSenseRow[],
  importKey: string,
) {
  const databasePath = createWorterDatabase(words, { senses })
  const word = prepareBundle({ databasePath, source }).collections.words.find(
    (candidate) => candidate.importKey === importKey,
  )
  if (!word) throw new Error(`No prepared word ${importKey}`)
  return word.meanings ?? []
}

describe('prepare: meanings', () => {
  test("lists a word's meanings in Wörter's order with definition, English terms and gloss, qualifier, usage labels and homograph", () => {
    const meanings = meaningsOf([machen], machenSenses, 'machen|verb')

    expect(
      meanings.map((meaning) => without(meaning, 'meaningId')),
    ).toEqual([
      {
        definitionGerman: 'tun, tätigen, handeln, ausführen, erledigen',
        englishGloss: 'to do, perform, carry out (an action)',
        englishTerms: ['do', 'perform'],
        homograph: null,
        qualifier: null,
        usageLabels: [],
      },
      {
        definitionGerman: 'in einen bestimmten Zustand versetzen',
        englishGloss: null,
        englishTerms: ['make', 'render'],
        homograph: null,
        qualifier: null,
        usageLabels: [],
      },
      {
        definitionGerman: 'koten oder urinieren',
        englishGloss: null,
        englishTerms: [],
        homograph: null,
        qualifier: null,
        usageLabels: ['euphemistic', 'colloquial'],
      },
    ])
  })

  test('keeps the homograph and the qualifier of a meaning', () => {
    const meanings = meaningsOf(
      [stift],
      [
        { english: '["pen"]', homograph: 1, id: 1, qualifier: 'der Stift', sort: 0, source_sense: '1', word_id: 4900 },
        { english: '["foundation"]', homograph: 2, id: 2, qualifier: 'das Stift', sort: 1, source_sense: '1', word_id: 4900 },
      ],
      'Stift|noun',
    )

    expect(meanings.map((meaning) => [meaning.homograph, meaning.qualifier, meaning.englishTerms])).toEqual([
      [1, 'der Stift', ['pen']],
      [2, 'das Stift', ['foundation']],
    ])
  })

  test('maps usage labels with spaces and brackets to their kebab-case values', () => {
    const meanings = meaningsOf(
      [machen],
      [{ id: 1, sort: 0, source_sense: '1', usage: '["regional (GDR)", "Austrian"]', word_id: 41 }],
      'machen|verb',
    )

    expect(meanings[0].usageLabels).toEqual(['regional-gdr', 'austrian'])
  })

  test('stops on a meaning usage label Vashabid does not know', () => {
    expect(() =>
      meaningsOf(
        [machen],
        [{ id: 1, sort: 0, source_sense: '1', usage: '["poetic-ish"]', word_id: 41 }],
        'machen|verb',
      ),
    ).toThrow(/usage label "poetic-ish"/)
  })

  test('a word without senses has no meanings', () => {
    expect(meaningsOf([machen, tun], machenSenses, 'tun|verb')).toEqual([])
  })
})

describe('prepare: topics of a meaning', () => {
  const topics = [
    { id: 'sport', name: 'Sport', name_de: 'Sport', sort: 2 },
    { id: 'work', name: 'Work & jobs', name_de: 'Arbeit & Beruf', sort: 1 },
    { id: 'family', name: 'Family', name_de: 'Familie', sort: 0 },
  ]
  const label = (sense_id: number, topic_id: string, evidence: string[]) => ({
    evidence: JSON.stringify(evidence),
    sense_id,
    topic_id,
    votes: new Set(evidence.map((entry) => entry.split(':')[0])).size,
    word_id: 41,
  })
  const topicsOf = (sense_topics: ReturnType<typeof label>[]) => {
    const databasePath = createWorterDatabase([machen], { senses: machenSenses, topics, sense_topics })
    return prepareBundle({ databasePath, source }).collections.words[0].meanings?.map((meaning) => meaning.topics)
  }

  test("gives a meaning its topics in the topics' order, and a meaning without one no topic list", () => {
    expect(
      topicsOf([label(333, 'sport', ['de:Sportart', 'en:Sports']), label(333, 'work', ['de:Beruf', 'head:Arbeit'])]),
    ).toEqual([['work', 'sport'], undefined, undefined])
  })

  test.each(['de-label:sports', 'de:Sportart', 'map:machen'])('keeps a topic with one vote from a sound source (%s)', (evidence) => {
    expect(topicsOf([label(333, 'sport', [evidence])])).toEqual([['sport'], undefined, undefined])
  })

  test.each(['en:Sports', 'def:Spiel', 'head:Spiel'])('leaves out a topic that rests on one weak guess (%s)', (evidence) => {
    expect(topicsOf([label(333, 'sport', [evidence])])).toEqual([undefined, undefined, undefined])
  })

  test('two weak guesses that agree are enough', () => {
    expect(topicsOf([label(334, 'sport', ['en:Sports', 'head:Spiel'])])).toEqual([undefined, ['sport'], undefined])
  })

  test("a meaning's topic does not become a topic of the word", () => {
    const databasePath = createWorterDatabase([machen], {
      senses: machenSenses,
      topics,
      sense_topics: [label(333, 'sport', ['de:Sportart'])],
    })

    expect(prepareBundle({ databasePath, source }).collections.words[0].topics).toBeUndefined()
  })
})

describe('prepare: meaning ids', () => {
  const ids = (senses: WorterSenseRow[], words: WorterWordRow[] = [machen], importKey = 'machen|verb') =>
    meaningsOf(words, senses, importKey).map((meaning) => meaning.meaningId)

  test('gives every meaning a fixed id of its own', () => {
    const meaningIds = ids(machenSenses)

    expect(meaningIds).toHaveLength(3)
    expect(new Set(meaningIds).size).toBe(3)
    for (const meaningId of meaningIds) expect(meaningId).toMatch(/^[0-9a-f]{16}$/)
  })

  test("keeps a meaning's id when Wörter reorders its senses and renumbers their rows", () => {
    const [first, second, third] = ids(machenSenses)
    const reordered = machenSenses.map((sense, index) => ({
      ...sense,
      id: 900 + index,
      sort: 10 - sense.sort,
    }))

    expect(ids(reordered)).toEqual([third, second, first])
  })

  test("keeps a meaning's id when Wörter rewrites its definition and English terms", () => {
    const before = ids(machenSenses)
    const rewritten = machenSenses.map((sense) =>
      sense.id === 334
        ? { ...sense, definition_de: 'in einen Zustand bringen', english: '["make"]' }
        : sense,
    )

    expect(ids(rewritten)).toEqual(before)
  })

  test('a sense without a sense number keeps its id as long as its content stays, wherever it moves', () => {
    const unnumbered: WorterSenseRow[] = [
      { english: '["he", "him"]', gloss_en: 'him, he', id: 2, sort: 1, source: 'wiktionary-en', word_id: 41 },
      { english: '["that"]', gloss_en: 'that', id: 8, sort: 2, source: 'wiktionary-en', word_id: 41 },
    ]
    const [him, that] = ids(unnumbered)

    expect(ids([{ ...unnumbered[1], id: 3, sort: 0 }, { ...unnumbered[0], id: 4, sort: 5 }])).toEqual([that, him])
  })

  test('two senses with the same number get distinct ids, in Wörter’s order', () => {
    const general: WorterWordRow = { ...stift, display: 'der General', id: 735, lemma: 'General', rank: 735 }
    const senses: WorterSenseRow[] = [
      { definition_de: 'Offiziersdienstgrad', id: 1, sort: 0, source_sense: '1', word_id: 735 },
      { definition_de: '(1a) über dem Generalleutnant', id: 2, sort: 1, source_sense: '1', word_id: 735 },
    ]

    const meaningIds = ids(senses, [general], 'General|noun')

    expect(new Set(meaningIds).size).toBe(2)
    expect(ids(senses.map((sense) => ({ ...sense, id: sense.id + 10 })), [general], 'General|noun')).toEqual(
      meaningIds,
    )
  })

  test('homographs with the same sense number get distinct ids', () => {
    const meaningIds = ids(
      [
        { homograph: 1, id: 1, qualifier: 'der Stift', sort: 0, source_sense: '1', word_id: 4900 },
        { homograph: 2, id: 2, qualifier: 'das Stift', sort: 1, source_sense: '1', word_id: 4900 },
      ],
      [stift],
      'Stift|noun',
    )

    expect(new Set(meaningIds).size).toBe(2)
  })

  test('the same sense number on two words gives two ids', () => {
    const databasePath = createWorterDatabase([machen, tun], {
      senses: [
        { id: 1, sort: 0, source_sense: '1', word_id: 41 },
        { id: 2, sort: 0, source_sense: '1', word_id: 49 },
      ],
    })

    const words = prepareBundle({ databasePath, source }).collections.words

    expect(words[0].meanings?.[0].meaningId).not.toBe(words[1].meanings?.[0].meaningId)
  })

  test("copies no sense provenance (Wörter's source and sense number)", () => {
    const databasePath = createWorterDatabase([machen], { senses: machenSenses })

    const serialized = JSON.stringify(prepareBundle({ databasePath, source }))

    expect(serialized).not.toContain('wiktionary')
    expect(serialized).not.toMatch(/source_?[sS]ense/)
  })
})

describe('prepare: synonyms and antonyms', () => {
  const unterlassen: WorterWordRow = { ...tun, display: 'unterlassen', id: 10579, lemma: 'unterlassen', rank: 10579, batch: 106 }
  const synonyms: WorterSynonymRow[] = [
    { kind: 'antonym', sense_id: 333, sort: 82, term: 'unterlassen', term_word_id: 10579, word_id: 41 },
    { kind: 'synonym', sense_id: 333, sort: 0, sources: '["wiktionary-de", "openthesaurus"]', term: 'tun', term_word_id: 49, word_id: 41 },
    { flagged: 1, kind: 'synonym', sense_id: 333, sort: 7, term: 'werkeln', usage: '["colloquial"]', word_id: 41 },
    { kind: 'synonym', sense_id: 334, sort: 20, term: 'versetzen', word_id: 41 },
    { kind: 'synonym', sense_id: null, sort: 81, term: 'schieben', term_word_id: 49, usage: '["colloquial"]', word_id: 41 },
    { kind: 'synonym', sense_id: null, sort: 78, term: 'ableisten', word_id: 41 },
  ]

  function prepared(words: WorterWordRow[] = [machen, tun, unterlassen], rows = synonyms) {
    const databasePath = createWorterDatabase(words, { senses: machenSenses, synonyms: rows })
    const word = prepareBundle({ databasePath, source }).collections.words.find(
      (candidate) => candidate.importKey === 'machen|verb',
    )
    if (!word) throw new Error('No prepared machen')
    return word
  }

  test("points each meaning's synonyms and antonyms at its meaning id, with usage labels, the flagged mark and the list word they are", () => {
    const word = prepared()
    const [doing, making, toilet] = word.meanings ?? []
    const of = (meaningId: null | string) =>
      (word.synonyms ?? []).filter((synonym) => synonym.meaningId === meaningId)

    expect(of(doing.meaningId)).toEqual([
      { flagged: false, kind: 'synonym', linkedWord: 'tun|verb', meaningId: doing.meaningId, term: 'tun', usageLabels: [] },
      { flagged: true, kind: 'synonym', linkedWord: null, meaningId: doing.meaningId, term: 'werkeln', usageLabels: ['colloquial'] },
      { flagged: false, kind: 'antonym', linkedWord: 'unterlassen|verb', meaningId: doing.meaningId, term: 'unterlassen', usageLabels: [] },
    ])
    expect(of(making.meaningId)).toEqual([
      { flagged: false, kind: 'synonym', linkedWord: null, meaningId: making.meaningId, term: 'versetzen', usageLabels: [] },
    ])
    expect(of(toilet.meaningId)).toEqual([])
  })

  test("keeps the word's synonyms in Wörter's order, the word-level ones (of no single meaning) without a meaning id", () => {
    const word = prepared()

    expect((word.synonyms ?? []).map((synonym) => synonym.term)).toEqual([
      'tun',
      'werkeln',
      'versetzen',
      'ableisten',
      'schieben',
      'unterlassen',
    ])
    expect((word.synonyms ?? []).filter((synonym) => synonym.meaningId === null)).toEqual([
      { flagged: false, kind: 'synonym', linkedWord: null, meaningId: null, term: 'ableisten', usageLabels: [] },
      { flagged: false, kind: 'synonym', linkedWord: 'tun|verb', meaningId: null, term: 'schieben', usageLabels: ['colloquial'] },
    ])
  })

  test('keeps the link to a list word outside the prepared batches (the load resolves it, or shows a plain term)', () => {
    const databasePath = createWorterDatabase([machen, tun, unterlassen], { senses: machenSenses, synonyms })

    const [word] = prepareBundle({ batches: [1], databasePath, source }).collections.words

    expect(word.synonyms?.at(-1)).toMatchObject({ linkedWord: 'unterlassen|verb', term: 'unterlassen' })
  })

  test("lists the word's top synonyms and antonyms with their usage labels and list words", () => {
    const word = prepared([
      {
        ...machen,
        antonyms: '["unterlassen"]',
        synonym_usage: '{"werkeln": ["colloquial"]}',
        synonyms: '["tun", "werkeln", "fertigen"]',
      },
      tun,
      unterlassen,
    ])

    expect(word.topSynonyms).toEqual([
      { kind: 'synonym', linkedWord: 'tun|verb', term: 'tun', usageLabels: [] },
      { kind: 'synonym', linkedWord: null, term: 'werkeln', usageLabels: ['colloquial'] },
      { kind: 'synonym', linkedWord: null, term: 'fertigen', usageLabels: [] },
      { kind: 'antonym', linkedWord: 'unterlassen|verb', term: 'unterlassen', usageLabels: [] },
    ])
  })

  test('stops on a synonym usage label Vashabid does not know', () => {
    expect(() =>
      prepared([machen, tun, unterlassen], [
        { kind: 'synonym', sense_id: 333, sort: 0, term: 'tun', usage: '["poetic-ish"]', word_id: 41 },
      ]),
    ).toThrow(/usage label "poetic-ish"/)
  })

  test('copies no synonym sources', () => {
    const databasePath = createWorterDatabase([machen, tun, unterlassen], { senses: machenSenses, synonyms })

    const serialized = JSON.stringify(prepareBundle({ databasePath, source }))

    expect(serialized).not.toContain('openthesaurus')
  })
})
