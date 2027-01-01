import { describe, expect, test } from 'vitest'

import { makeWordQuiz, type MeaningCandidate, type QuizWord } from './questions'

const haus: QuizWord = {
  article: 'das',
  examples: [],
  fixedPrepositions: [],
  headword: 'Haus',
  lemma: 'Haus',
  meanings: [{ englishTerms: ['home', 'building (dwelling)'], synonyms: [] }],
  noun: { allArticles: ['das'], cases: [], pluralIssue: null, pluralOnly: false, singularOnly: false },
  preposition: null,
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
    noun: { ...haus.noun!, allArticles: [], pluralOnly: true },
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
    const pruegel: QuizWord = { ...eltern, article: 'der', headword: 'Prügel (pl.)', lemma: 'Prügel', noun: { ...haus.noun!, allArticles: ['der'], pluralOnly: true } }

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
    ['a plural-only noun', { ...haus, noun: { ...haus.noun!, allArticles: ['die' as const], pluralOnly: true } }],
    ['a noun with two genders', { ...haus, noun: { ...haus.noun!, allArticles: ['das' as const, 'der' as const] } }],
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
  verb: { meaningPatterns: [], objectCases: [], prepositions: [], reflexive: null, separablePrefix: null },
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
    const aufstehen: QuizWord = { ...gehen, lemma: 'aufstehen', headword: 'aufstehen', verb: { ...gehen.verb!, separablePrefix: 'auf' } }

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
    const question = listeningOf({ ...haus, noun: { ...haus.noun!, allArticles: ['das', 'der'] }, pronunciation: recording })!

    expect(question.accepted).toEqual(['Haus', 'das Haus', 'der Haus'])
  })

  test("accepts another word's headword", () => {
    expect(listeningOf({ ...gehen, pronunciation: recording })!.accepted).toEqual(['gehen'])
  })

  test('is left out without a recording', () => {
    expect(listeningOf(haus)).toBeUndefined()
  })
})

/** A case table as the word page has it: nominative, accusative, dative, genitive, each singular and plural. */
function cases(...rows: [singular: null | string, plural: null | string][]) {
  return (['nominative', 'accusative', 'dative', 'genitive'] as const).map((grammaticalCase, index) => ({
    grammaticalCase,
    plural: rows[index][1],
    singular: rows[index][0],
  }))
}

const mann: QuizWord = {
  ...haus,
  article: 'der',
  headword: 'Mann',
  lemma: 'Mann',
  noun: {
    allArticles: ['der'],
    cases: cases(
      ['der Mann', 'die Männer / die Mannen'],
      ['den Mann', 'die Männer / die Mannen'],
      ['dem Mann / dem Manne', 'den Männern / den Mannen'],
      ['des Mannes / des Manns', 'der Männer / der Mannen'],
    ),
    pluralIssue: null,
    pluralOnly: false,
    singularOnly: false,
  },
  slug: 'der-mann',
}

const slugs = Array.from({ length: 40 }, (_, index) => `word-${index}`)

describe("a noun's case question", () => {
  const formOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'case-form')
  const asked = (word: QuizWord) =>
    new Set(slugs.map((slug) => formOf({ ...word, slug })).map((question) => question && `${question.grammaticalCase} ${question.number}`))

  test('asks for a form that differs from the nominative, and never for the genitive plural', () => {
    expect(asked(mann)).toEqual(new Set(['accusative singular', 'dative singular', 'genitive singular', 'dative plural']))
  })

  test('accepts every form of the table and shows them all; the noun stands without its article', () => {
    const question = slugs.map((slug) => formOf({ ...mann, slug })!).find((q) => q.number === 'plural')

    expect(question).toEqual({
      accepted: ['den Männern', 'den Mannen'],
      answer: 'den Männern / den Mannen',
      grammaticalCase: 'dative',
      noun: 'Mann',
      number: 'plural',
      type: 'case-form',
    })
  })

  test("doesn't ask for an accusative that is the nominative", () => {
    const frau: QuizWord = {
      ...mann,
      article: 'die',
      headword: 'Frau',
      noun: {
        ...mann.noun!,
        allArticles: ['die'],
        cases: cases(['die Frau', 'die Frauen'], ['die Frau', 'die Frauen'], ['der Frau', 'den Frauen'], ['der Frau', 'der Frauen']),
      },
    }

    expect(asked(frau)).toEqual(new Set(['dative singular', 'genitive singular', 'dative plural']))
  })

  test('asks a noun that changes in the accusative (den Menschen) for that change', () => {
    const mensch: QuizWord = {
      ...mann,
      headword: 'Mensch',
      noun: {
        ...mann.noun!,
        cases: cases(['der Mensch', 'die Menschen'], ['den Menschen', 'die Menschen'], ['dem Menschen', 'den Menschen'], ['des Menschen', 'der Menschen']),
      },
    }

    expect(asked(mensch)).toEqual(new Set(['accusative singular', 'dative singular']))
  })

  test('takes only the forms with der, die or das of a noun that is declined like an adjective', () => {
    const deutsche: QuizWord = {
      ...mann,
      headword: 'Deutsche',
      noun: {
        ...mann.noun!,
        cases: cases(
          ['Deutscher / der Deutsche / ein Deutscher', null],
          ['Deutschen / den Deutschen / einen Deutschen', null],
          ['Deutschem / dem Deutschen / einem Deutschen', null],
          ['Deutschen / des Deutschen / eines Deutschen', null],
        ),
      },
    }

    for (const slug of slugs) {
      expect(formOf({ ...deutsche, slug })!.accepted).toHaveLength(1)
      expect(formOf({ ...deutsche, slug })!.answer).toMatch(/^de[nm] Deutschen$/)
    }
  })

  test('asks a plural-only noun for its dative plural', () => {
    const leute: QuizWord = {
      ...mann,
      article: 'die',
      headword: 'Leute (pl.)',
      lemma: 'Leute',
      noun: {
        ...mann.noun!,
        allArticles: ['die'],
        cases: cases([null, 'die Leute'], [null, 'die Leute'], [null, 'den Leuten'], [null, 'der Leute']),
        pluralOnly: true,
      },
    }

    expect(formOf(leute)).toMatchObject({ accepted: ['den Leuten'], noun: 'Leute', number: 'plural' })
  })

  test.each([
    ['without a case table', { ...mann.noun!, cases: [] }],
    ['with two genders', { ...mann.noun!, allArticles: ['der' as const, 'das' as const] }],
    [
      'whose table has another gender than the page',
      { ...mann.noun!, cases: cases(['das Mann', null], ['das Mann', null], ['dem Mann', null], ['des Manns', null]) },
    ],
  ])('is left out for a noun %s', (_, noun) => {
    expect(formOf({ ...mann, noun })).toBeUndefined()
  })

  test.each([
    ['singular only', { singularOnly: true }],
    ['a doubtful plural', { pluralIssue: 'rare' }],
  ])('asks for no plural: %s', (_, extra) => {
    expect([...asked({ ...mann, noun: { ...mann.noun!, ...extra } })].join()).not.toContain('plural')
  })
})

describe('the case a word takes', () => {
  const caseOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'case')
  const preposition = (headword: string, governedCases: NonNullable<QuizWord['preposition']>['governedCases'], caseNote: null | string = null) =>
    caseOf({ ...haus, article: null, headword, lemma: headword, noun: null, preposition: { caseNote, governedCases }, slug: headword, wordType: 'preposition' })

  test('asks for the case of a preposition', () => {
    expect(preposition('mit', ['dative'])).toEqual({
      answer: 'Dativ',
      german: 'mit',
      meaning: null,
      of: 'preposition',
      options: ['Akkusativ', 'Dativ', 'Genitiv', 'Akkusativ oder Dativ'],
      type: 'case',
    })
  })

  test('takes both cases for a two-way preposition', () => {
    expect(preposition('in', ['accusative', 'dative'], 'Akkusativ for movement, Dativ for location.')).toMatchObject({
      answer: 'Akkusativ oder Dativ',
    })
  })

  test('offers no case that the note says also occurs', () => {
    expect(preposition('wegen', ['genitive'], 'In everyday speech often used with Dativ.')).toMatchObject({
      answer: 'Genitiv',
      options: ['Akkusativ', 'Genitiv', 'Akkusativ oder Dativ'],
    })
  })

  test.each([
    ['dank', ['dative' as const, 'genitive' as const], null],
    ['entlang', ['accusative' as const], 'Akkusativ after the noun; Dativ or Genitiv before it.'],
    ['gen', [], null],
  ])('leaves out a preposition without one clear answer: %s', (headword, governed, note) => {
    expect(preposition(headword, governed, note)).toBeUndefined()
  })

  const withPatterns = (
    lemma: string,
    patterns: [pattern: string, englishMeaning: null | string][],
    verb: Partial<NonNullable<QuizWord['verb']>> = {},
  ) =>
    caseOf({
      ...gehen,
      headword: lemma,
      lemma,
      slug: lemma,
      verb: { ...gehen.verb!, meaningPatterns: patterns.map(([pattern, englishMeaning]) => ({ englishMeaning, pattern })), ...verb },
    })

  test('asks for the case after a verb with a two-way preposition, in the meaning the dictionary gives', () => {
    expect(withPatterns('warten', [['with auf (+ accusative)', 'to wait (for)']])).toEqual({
      answer: 'Akkusativ',
      german: 'warten auf',
      meaning: 'to wait (for)',
      of: 'phrase',
      options: ['Akkusativ', 'Dativ', 'Genitiv'],
      type: 'case',
    })
    expect(withPatterns('haften', [['with an (+ dative) ‘to someone/something’', 'to stick']])).toMatchObject({
      answer: 'Dativ',
      german: 'haften an',
    })
  })

  test('leaves out a pattern whose case the measured one contradicts', () => {
    const patterns: [string, string][] = [['with in (+ dative)', 'to move in']]
    const measured = (preposition: string, grammaticalCase: 'accusative' | 'dative' | null) =>
      withPatterns('einziehen', patterns, { prepositions: [{ grammaticalCase, preposition }] })

    expect(measured('in', 'accusative')).toBeUndefined()
    expect(measured('in', 'dative')).toMatchObject({ answer: 'Dativ' })
    expect(measured('in', null)).toMatchObject({ answer: 'Dativ' })
    expect(measured('auf', 'accusative')).toMatchObject({ answer: 'Dativ' })
  })

  test.each([
    ['only' as const, 'sich freuen auf'],
    ['often' as const, '(sich) freuen auf'],
    ['also' as const, '(sich) freuen auf'],
  ])('names a verb that is %s reflexive with sich', (use, german) => {
    const reflexive = { infinitive: 'sich freuen', pronoun: 'accusative' as const, share: null, use }
    expect(withPatterns('freuen', [['with auf (+ accusative)', 'to look forward to']], { reflexive })).toMatchObject({ german })
  })

  test('asks for the case of the one object of a verb where dictionary and measured cases agree', () => {
    const patterns: [string, string][] = [['with dative ‘someone’ and bei (+ dative) ‘with’', 'to help']]

    expect(withPatterns('helfen', patterns, { objectCases: ['dative'] })).toMatchObject({ answer: 'Dativ', german: 'helfen', meaning: 'to help' })
    expect(withPatterns('helfen', patterns)).toBeUndefined()
    expect(withPatterns('erklären', [['with dative ‘to someone’', 'to explain']], { objectCases: ['accusative', 'dative'] })).toBeUndefined()
    expect(withPatterns('danken', [], { objectCases: ['dative'] })).toBeUndefined()
  })

  test('prefers the preposition to the object', () => {
    const patterns: [string, string][] = [['with dative', 'to suit'], ['with auf (+ accusative) ‘someone’', 'to fancy']]
    expect(withPatterns('stehen', patterns, { objectCases: ['dative'] })).toMatchObject({ german: 'stehen auf' })
  })

  test.each([
    ['another preposition', 'with von (+ dative) ‘someone’', 'to say goodbye'],
    ['a choice of cases', 'with accusative or dative ‘someone’', 'to benefit'],
    ['a second part', 'with auf (+ accusative) or in (+ accusative) ‘a body part’', 'to be hard on'],
    ['no meaning', 'with auf (+ accusative)', null],
    ['a meaning too long to show', 'with auf (+ accusative)', 'to play '.repeat(20)],
  ])('leaves out a verb pattern with %s', (_, pattern, meaning) => {
    expect(withPatterns('verb', [[pattern, meaning]], { objectCases: ['dative'] })).toBeUndefined()
  })

  test('asks for the case after an adjective with a two-way preposition', () => {
    const stolz: QuizWord = { ...gehen, headword: 'stolz', lemma: 'stolz', slug: 'stolz', verb: null, wordType: 'adjective' }
    const row = (display: string, prep: string, grammaticalCase: 'accusative' | 'dative' | null) => ({ display, english: 'proud of', grammaticalCase, preposition: prep })

    expect(caseOf({ ...stolz, fixedPrepositions: [row('stolz auf + Akk', 'auf', 'accusative')] })).toMatchObject({
      answer: 'Akkusativ',
      german: 'stolz auf',
      meaning: 'proud of',
      options: ['Akkusativ', 'Dativ', 'Genitiv'],
    })
    expect(caseOf({ ...stolz, fixedPrepositions: [row('zufrieden mit + Dat', 'mit', 'dative')] })).toBeUndefined()
    expect(caseOf({ ...stolz, fixedPrepositions: [row('stolz auf', 'auf', null)] })).toBeUndefined()
  })
})

describe('sentence order question', () => {
  const orderOf = (word: QuizWord) => makeWordQuiz(word, []).find((question) => question.type === 'order')

  test('shuffles all but the first word of a shown example, with its translation', () => {
    const question = orderOf({ ...gehen, examples: [example(1, 'Wir wollen heute ins Kino gehen.', 'We want to go to the cinema today.')] })!

    expect(question).toMatchObject({
      answer: ['wollen', 'heute', 'ins', 'Kino', 'gehen'],
      end: '.',
      start: 'Wir',
      translation: 'We want to go to the cinema today.',
      type: 'order',
    })
    expect([...question.words].sort()).toEqual([...question.answer].sort())
  })

  test('never shows the words in their order already, and is the same every time', () => {
    for (const slug of slugs) {
      const word = { ...gehen, examples: [example(1, 'Er hat das das Buch.')], slug }
      expect(orderOf(word)!.words.join(' ')).not.toBe('hat das das Buch')
      expect(orderOf(word)).toEqual(orderOf(word))
    }
  })

  test("takes another sentence than the gap's", () => {
    for (const slug of slugs) {
      const word = { ...gehen, examples: [example(1, 'Er [geht] jetzt nach Hause.'), example(2, 'Sie [geht] gern ins Kino.')], slug }
      const gap = gapOf(word)!
      const order = orderOf(word)!
      expect(`${order.start} ${order.answer.join(' ')}${order.end}`).not.toBe(`${gap.before}${gap.answer}${gap.after}`)
    }
    expect(orderOf({ ...gehen, examples: [example(1, 'Er [geht] jetzt nach Hause.')] })).toBeUndefined()
  })

  test.each([
    ['too short', 'Wir gehen jetzt.'],
    ['too long', 'Wir gehen heute Abend mit allen unseren Freunden ins Kino.'],
    ['two clauses', 'Ich weiß, dass er geht.'],
    ['two sentences', 'Er geht. Sie bleibt noch hier.'],
    ['a list whose parts can change places', 'Ich mag Kaffee und Tee.'],
    ['a quotation', 'Er sagt „geh“ zu mir.'],
    ['all the same word', 'Geh weiter weiter weiter.'],
  ])('leaves out a sentence: %s', (_, sentence) => {
    expect(orderOf({ ...gehen, examples: [example(1, sentence)] })).toBeUndefined()
  })

  test('leaves out a sentence without a translation, which says which order is meant', () => {
    expect(orderOf({ ...gehen, examples: [example(1, 'Er geht jetzt nach Hause.', null)] })).toBeUndefined()
  })

  test('has the Bangla translation for a reader who has one', () => {
    const sentence = { ...example(1, 'Wir wollen ins Kino gehen.'), banglaTranslation: 'অনুবাদ' }
    expect(orderOf({ ...gehen, examples: [sentence] })).toMatchObject({ banglaTranslation: 'অনুবাদ' })
  })
})

test('asks at most one question of each type, in order, and none for a word without data', () => {
  const full: QuizWord = {
    ...mann,
    examples: [example(1, 'Der [Mann] ist alt.'), example(2, 'Das ist ein guter [Mann].')],
    pronunciation: { commonsFileUrl: null, recordingUrl: 'https://upload.wikimedia.org/x/De-Haus.ogg' },
  }

  expect(makeWordQuiz(full, others).map((question) => question.type)).toEqual([
    'meaning',
    'article',
    'case-form',
    'gap',
    'order',
    'listening',
  ])
  expect(
    makeWordQuiz({ ...gehen, support: { english: { meanings: [] } } }, others),
  ).toEqual([])
})
