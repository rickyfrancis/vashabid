import { describe, expect, test } from 'vitest'

import { makeWordQuiz, type MeaningCandidate, type QuizWord } from './questions'

const haus: QuizWord = {
  article: 'das',
  examples: [],
  headword: 'Haus',
  lemma: 'Haus',
  meanings: [{ englishTerms: ['home', 'building (dwelling)'], synonyms: [] }],
  noun: { allArticles: ['das'], pluralOnly: false },
  pronunciation: { commonsFileUrl: null, recordingUrl: null },
  slug: 'haus',
  topSynonyms: { synonyms: [] },
  support: { english: { meanings: ['house', 'a household'] } },
  verb: null,
  wordSynonyms: { synonyms: [] },
  wordType: 'noun',
}

const candidate = (slug: string, meanings: string[], extra: Partial<MeaningCandidate> = {}): MeaningCandidate => ({
  english: meanings,
  lemma: slug,
  meanings: [],
  synonyms: [],
  rank: 10,
  slug,
  usageLabels: [],
  ...extra,
})

const others = [
  candidate('baum', ['tree']),
  candidate('tisch', ['table']),
  candidate('hund', ['dog']),
  candidate('stadt', ['city']),
  candidate('buch', ['book']),
]

const meaningOf = (word: QuizWord, candidates: MeaningCandidate[], hide = false) =>
  makeWordQuiz(word, candidates, { hideVulgarAndOffensiveWords: hide }).find((question) => question.type === 'meaning')

describe('meaning question', () => {
  test("asks for the word's first English meaning among four", () => {
    const question = meaningOf(haus, others)!

    expect(question).toMatchObject({ answer: 'house', german: 'Haus', type: 'meaning' })
    expect(question.options).toHaveLength(4)
    expect(question.options).toContain('house')
    expect(new Set(question.options).size).toBe(4)
  })

  test.each([
    ['another case', 'HOUSE'],
    ['an article', 'the house'],
    ['brackets', 'house (building)'],
    ['a list', 'hut; house'],
    ["a meaning's term", 'Home'],
    ['a term with brackets on the word', 'building'],
    ['another of the word\'s meanings', 'household'],
  ])('never offers a wrong option that is a right meaning: %s', (_, term) => {
    const trap = candidate('falle', [term])
    const question = meaningOf(haus, [trap, ...others.slice(0, 3)])!

    expect(question.options).not.toContain(term)
  })

  test('compares verbs without "to"', () => {
    const verb: QuizWord = { ...haus, article: null, noun: null, slug: 'gehen', support: { english: { meanings: ['to go'] } }, meanings: [], wordType: 'verb', headword: 'gehen', lemma: 'gehen' }
    const question = meaningOf(verb, [candidate('laufen', ['go']), ...others.slice(0, 3)])!

    expect(question.options).not.toContain('go')
  })

  test('takes a candidate whose later meaning fits the word for none of the options', () => {
    const question = meaningOf(haus, [candidate('heim', ['dorm', 'home']), ...others.slice(0, 3)])!

    expect(question.options).not.toContain('dorm')
  })

  test('has no two options that share an English term', () => {
    const question = meaningOf(haus, [
      candidate('a', ['tree', 'wood']),
      candidate('b', ['timber', 'wood']),
      candidate('c', ['dog']),
      candidate('d', ['city']),
    ])!

    expect(question.options.filter((option) => option === 'tree' || option === 'timber')).toHaveLength(1)
  })

  test('is left out with fewer than three good wrong options', () => {
    expect(meaningOf(haus, others.slice(0, 2))).toBeUndefined()
  })

  test('is left out for a word without English terms', () => {
    expect(meaningOf({ ...haus, support: { english: { meanings: [] } } }, others)).toBeUndefined()
  })

  test('never takes an option from a hidden word with "hide vulgar and offensive words" on', () => {
    const rude = [
      candidate('x', ['rude one'], { usageLabels: ['vulgar'] }),
      candidate('y', ['rude two'], { meanings: [{ usageLabels: ['offensive'] }] }),
    ]

    expect(meaningOf(haus, [...rude, ...others.slice(0, 2)], true)).toBeUndefined()
    expect(meaningOf(haus, [...rude, ...others.slice(0, 2)], false)).toBeDefined()
  })

  test('is the same every time, whatever order the candidates come in', () => {
    expect(meaningOf(haus, [...others].reverse())).toEqual(meaningOf(haus, others))
  })

  test("doesn't always put the right option in the same place", () => {
    const places = new Set(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((slug) => meaningOf({ ...haus, slug }, others)!.options.indexOf('house')),
    )

    expect(places.size).toBeGreaterThan(2)
  })
})

describe('a wrong option that would also be right', () => {
  const three = others.slice(0, 3)
  const offered = (trap: MeaningCandidate, word: QuizWord = haus) => meaningOf(word, [trap, ...three])!.options

  test("is a candidate whose meanings' terms include one of the word's", () => {
    const auftanken = candidate('auftanken', ['refuel'], { meanings: [{ englishTerms: [{ term: 'home' }] }] })

    expect(offered(auftanken)).not.toContain('refuel')
  })

  const named = { flagged: false, usageLabels: [] }
  test.each([
    ["a meaning's synonym, by its page", { meanings: [{ englishTerms: [], synonyms: [{ ...named, slug: 'bude', term: 'x' }] }] }],
    ['a synonym of the whole word, by its term', { wordSynonyms: { synonyms: [{ ...named, slug: null, term: 'Bude' }] } }],
    ['a top synonym', { topSynonyms: { synonyms: [{ ...named, slug: 'bude', term: 'x' }] } }],
  ])('is a candidate the word names as %s', (_, synonyms) => {
    const bude = candidate('bude', ['shack'], { lemma: 'Bude' })

    expect(offered(bude, { ...haus, ...synonyms })).not.toContain('shack')
  })

  test('is a candidate that names the word as its synonym', () => {
    expect(offered(candidate('bude', ['shack'], { synonyms: ['Haus'] }))).not.toContain('shack')
  })

  test.each([
    ['inside one of the word\'s terms', 'idiot', 'complete idiot'],
    ['around one of the word\'s terms', 'complete idiot', 'idiot'],
    ['the same words, hyphenated', 'good-bye', 'good bye'],
  ])('is an option %s', (_, option, term) => {
    const word = { ...haus, meanings: [], support: { english: { meanings: [term] } } }

    expect(offered(candidate('trap', [option]), word)).not.toContain(option)
  })

  test('is one of two options whose words contain each other', () => {
    const options = meaningOf(haus, [candidate('a', ['idiot']), candidate('b', ['complete idiot']), ...three.slice(0, 2)])!.options

    expect(options.filter((option) => option.endsWith('idiot'))).toHaveLength(1)
  })
})

describe('a headword with "(pl.)" or a slash', () => {
  const recording = { commonsFileUrl: null, recordingUrl: 'https://upload.wikimedia.org/x/a.ogg' }
  const eltern: QuizWord = {
    ...haus,
    article: null,
    headword: 'die Eltern (pl.)',
    lemma: 'Eltern',
    noun: { allArticles: [], pluralOnly: true },
    pronunciation: recording,
    slug: 'die-eltern-pl',
    support: { english: { meanings: ['parents'] } },
  }
  const kein: QuizWord = {
    ...haus,
    article: null,
    headword: 'kein / keine',
    lemma: 'kein',
    noun: null,
    pronunciation: recording,
    slug: 'kein-keine',
    wordType: 'article-determiner',
  }
  const listeningOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'listening')

  test('takes a plural-only noun with or without die', () => {
    expect(listeningOf(eltern)).toMatchObject({ accepted: ['Eltern', 'die Eltern'], answer: 'die Eltern' })
  })

  test('takes die for a plural-only noun that has a gender', () => {
    const pruegel: QuizWord = { ...eltern, article: 'der', headword: 'Prügel (pl.)', lemma: 'Prügel', noun: { allArticles: ['der'], pluralOnly: true } }

    expect(listeningOf(pruegel)).toMatchObject({ accepted: ['Prügel', 'die Prügel'], answer: 'die Prügel' })
  })

  test('takes every form a slash names', () => {
    expect(listeningOf(kein)).toMatchObject({ accepted: ['kein', 'keine'], answer: 'kein / keine' })
  })

  test('asks the meaning of the word without "(pl.)"', () => {
    expect(meaningOf(eltern, others)).toMatchObject({ german: 'die Eltern' })
    expect(meaningOf(kein, others)).toMatchObject({ german: 'kein / keine' })
  })

  test('hints at the gap with every form of a slash, and with the bare plural', () => {
    expect(gapOf({ ...kein, examples: [example(1, 'Ich habe [keine] Zeit.')] })).toMatchObject({ hint: 'kein / keine' })
    expect(gapOf({ ...eltern, examples: [example(1, 'Meine [Eltern] sind da.')] })).toMatchObject({ hint: 'Eltern' })
  })
})

describe('article question', () => {
  const articleOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'article')

  test("asks for a noun's one article", () => {
    expect(articleOf(haus)).toEqual({ answer: 'das', noun: 'Haus', type: 'article' })
  })

  test.each([
    ['not a noun', { ...haus, article: null, noun: null, wordType: 'verb' as const }],
    ['a noun without an article', { ...haus, article: null }],
    ['a plural-only noun', { ...haus, noun: { allArticles: ['die' as const], pluralOnly: true } }],
    ['a noun with two genders', { ...haus, noun: { allArticles: ['das' as const, 'der' as const], pluralOnly: false } }],
  ])('is left out: %s', (_, word) => {
    expect(articleOf(word)).toBeUndefined()
  })
})

/** A sentence whose segments mark the page's word at each `[…]`. */
function example(id: number, marked: string, translation: null | string = 'Translation.') {
  const segments = marked
    .split(/(\[[^\]]*\])/)
    .filter(Boolean)
    .map((part) => (part.startsWith('[') ? { current: true as const, text: part.slice(1, -1) } : { text: part }))
  return { englishTranslation: translation, germanSentence: segments.map((s) => s.text).join(''), id, segments }
}

const gehen: QuizWord = {
  ...haus,
  article: null,
  headword: 'gehen',
  lemma: 'gehen',
  noun: null,
  slug: 'gehen',
  verb: { separablePrefix: null },
  wordType: 'verb',
}

const gapOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'gap')

describe('gap question', () => {
  test('leaves the word out of a shown example, with the dictionary form as the hint', () => {
    expect(gapOf({ ...gehen, examples: [example(1, 'Er [geht] heim.', 'He goes home.')] })).toEqual({
      accepted: ['geht'],
      after: ' heim.',
      answer: 'geht',
      before: 'Er ',
      hint: 'gehen',
      translation: 'He goes home.',
      type: 'gap',
    })
  })

  test('accepts the small letter too at the start of a sentence, also after quotes', () => {
    expect(gapOf({ ...gehen, examples: [example(1, '[Gehst] du?')] })!.accepted).toEqual(['Gehst', 'gehst'])
    expect(gapOf({ ...gehen, examples: [example(1, 'Er ruft: „[Geh]!“')] })!.accepted).toEqual(['Geh', 'geh'])
    expect(gapOf({ ...gehen, examples: [example(1, 'Nun. [Geht] jetzt.')] })!.accepted).toEqual(['Geht', 'geht'])
  })

  test("keeps a noun's capital letter", () => {
    expect(gapOf({ ...haus, examples: [example(1, '[Häuser] sind teuer.')] })!.accepted).toEqual(['Häuser'])
  })

  test('prefers an example whose form differs from the dictionary form', () => {
    for (const slug of ['a', 'b', 'c', 'd', 'e']) {
      const question = gapOf({ ...gehen, examples: [example(1, 'Wir [gehen].'), example(2, 'Er [geht].')], slug })
      expect(question!.answer).toBe('geht')
    }
  })

  test('takes the dictionary form when there is no other', () => {
    expect(gapOf({ ...gehen, examples: [example(1, 'Wir [gehen].')] })!.answer).toBe('gehen')
  })

  test('is the same whatever order the examples come in (comprehensible input sorts them)', () => {
    const examples = [example(1, 'Er [geht].'), example(2, 'Du [gehst].'), example(3, 'Ich [gehe].')]

    expect(gapOf({ ...gehen, examples: [...examples].reverse() })).toEqual(gapOf({ ...gehen, examples }))
  })

  test.each([
    ['no example', []],
    ['the word not marked', [example(1, 'Er ist fort.')]],
    ['the word in two places', [example(1, 'Wir [gehen] und [gehen].')]],
    ['the word again, unmarked', [example(1, 'Geh, [geh] schon.')]],
    ['part of a written word', [example(1, 'Er ist [geh]behindert.')]],
    ['part of a hyphenated word', [example(1, 'Die [Geh]-Hilfe.')]],
    ['two written words', [example(1, 'Er [geht aus].')]],
  ])('is left out: %s', (_, examples) => {
    expect(gapOf({ ...gehen, examples })).toBeUndefined()
  })

  test('leaves out a separated verb, whose prefix stands elsewhere', () => {
    const aufstehen: QuizWord = { ...gehen, lemma: 'aufstehen', headword: 'aufstehen', verb: { separablePrefix: 'auf' } }

    expect(gapOf({ ...aufstehen, examples: [example(1, 'Ich [stehe] um sieben auf.')] })).toBeUndefined()
    expect(gapOf({ ...aufstehen, examples: [example(1, 'Er ist [aufgestanden].')] })!.answer).toBe('aufgestanden')
  })
})

describe('listening question', () => {
  const recording = { commonsFileUrl: 'https://commons.wikimedia.org/wiki/File:De-Haus.ogg', recordingUrl: 'https://upload.wikimedia.org/x/De-Haus.ogg' }
  const listeningOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'listening')

  test('accepts a noun with or without its article', () => {
    expect(listeningOf({ ...haus, pronunciation: recording })).toEqual({
      accepted: ['Haus', 'das Haus'],
      answer: 'das Haus',
      ...recording,
      type: 'listening',
    })
  })

  test('accepts either article of a noun with two', () => {
    const question = listeningOf({ ...haus, noun: { allArticles: ['das', 'der'], pluralOnly: false }, pronunciation: recording })!

    expect(question.accepted).toEqual(['Haus', 'das Haus', 'der Haus'])
  })

  test("accepts another word's headword", () => {
    expect(listeningOf({ ...gehen, pronunciation: recording })!.accepted).toEqual(['gehen'])
  })

  test('is left out without a recording', () => {
    expect(listeningOf(haus)).toBeUndefined()
  })
})

test('asks at most one question of each type, in order, and none for a word without data', () => {
  const full: QuizWord = {
    ...haus,
    examples: [example(1, 'Das [Haus] ist alt.')],
    pronunciation: { commonsFileUrl: null, recordingUrl: 'https://upload.wikimedia.org/x/De-Haus.ogg' },
  }

  expect(makeWordQuiz(full, others).map((question) => question.type)).toEqual(['meaning', 'article', 'gap', 'listening'])
  expect(
    makeWordQuiz({ ...gehen, support: { english: { meanings: [] } } }, others),
  ).toEqual([])
})
