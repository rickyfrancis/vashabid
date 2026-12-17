import { describe, expect, test } from 'vitest'

import { askPattern, patternKeys, type PatternNoun } from './patterns'
import { frau, herz, junge, kind, leute, mann, name, obst, patternNoun } from './test-support/pattern-nouns'

// The grammar of pattern cards (#94): the 24 article patterns, what each asks
// of a noun, and every answer that is right.

const answers = (pattern: string, noun: PatternNoun) => askPattern(pattern, noun)?.accepted ?? null

describe('the 24 article patterns', () => {
  // For a regular noun of each gender: the question as it reads, and the answers.
  test.each([
    ['article:accusative:definite:masculine', mann, 'für ___ (der Mann)', ['den Mann']],
    ['article:accusative:definite:feminine', frau, 'für ___ (die Frau)', ['die Frau']],
    ['article:accusative:definite:neuter', kind, 'für ___ (das Kind)', ['das Kind']],
    ['article:accusative:definite:plural', kind, 'für ___ (die Kinder)', ['die Kinder']],
    ['article:accusative:indefinite:masculine', mann, 'für ___ (der Mann)', ['einen Mann']],
    ['article:accusative:indefinite:feminine', frau, 'für ___ (die Frau)', ['eine Frau']],
    ['article:accusative:indefinite:neuter', kind, 'für ___ (das Kind)', ['ein Kind']],
    ['article:accusative:indefinite:plural', kind, 'für ___ (die Kinder)', ['keine Kinder']],
    ['article:dative:definite:masculine', mann, 'mit ___ (der Mann)', ['dem Mann', 'dem Manne']],
    ['article:dative:definite:feminine', frau, 'mit ___ (die Frau)', ['der Frau']],
    ['article:dative:definite:neuter', kind, 'mit ___ (das Kind)', ['dem Kind', 'dem Kinde']],
    ['article:dative:definite:plural', kind, 'mit ___ (die Kinder)', ['den Kindern']],
    ['article:dative:indefinite:masculine', mann, 'mit ___ (der Mann)', ['einem Mann', 'einem Manne']],
    ['article:dative:indefinite:feminine', frau, 'mit ___ (die Frau)', ['einer Frau']],
    ['article:dative:indefinite:neuter', kind, 'mit ___ (das Kind)', ['einem Kind', 'einem Kinde']],
    ['article:dative:indefinite:plural', kind, 'mit ___ (die Kinder)', ['keinen Kindern']],
    ['article:genitive:definite:masculine', mann, 'wegen ___ (der Mann)', ['des Mannes', 'des Manns']],
    ['article:genitive:definite:feminine', frau, 'wegen ___ (die Frau)', ['der Frau']],
    ['article:genitive:definite:neuter', kind, 'wegen ___ (das Kind)', ['des Kindes', 'des Kinds']],
    ['article:genitive:definite:plural', kind, 'wegen ___ (die Kinder)', ['der Kinder']],
    ['article:genitive:indefinite:masculine', mann, 'wegen ___ (der Mann)', ['eines Mannes', 'eines Manns']],
    ['article:genitive:indefinite:feminine', frau, 'wegen ___ (die Frau)', ['einer Frau']],
    ['article:genitive:indefinite:neuter', kind, 'wegen ___ (das Kind)', ['eines Kindes', 'eines Kinds']],
    ['article:genitive:indefinite:plural', kind, 'wegen ___ (die Kinder)', ['keiner Kinder']],
  ])('%s', (pattern, noun, question, accepted) => {
    const asked = askPattern(pattern, noun)!
    const [, grammaticalCase, articleKind, gender] = pattern.split(':')

    expect(`${asked.question.preposition} ___ (${asked.question.noun})`).toBe(question)
    expect(asked.question).toMatchObject({ articleKind, grammaticalCase, plural: gender === 'plural' })
    expect(asked.accepted).toEqual(accepted)
  })

  test('are introduced accusative, dative, genitive; within each, definite before indefinite', () => {
    expect(patternKeys).toHaveLength(24)
    expect(new Set(patternKeys).size).toBe(24)
    const steps = patternKeys.map((key) => key.split(':').slice(1, 3).join(' '))
    expect([...new Set(steps)]).toEqual([
      'accusative definite',
      'accusative indefinite',
      'dative definite',
      'dative indefinite',
      'genitive definite',
      'genitive indefinite',
    ])
    expect(steps).toEqual([...steps].sort((a, b) => steps.indexOf(a) - steps.indexOf(b)))
  })

  test('a key that is no pattern, or not one yet, asks nothing', () => {
    for (const key of ['', 'article:nominative:definite:masculine', 'adjective:dative:weak:feminine']) {
      expect(askPattern(key, mann)).toBeNull()
    }
  })
})

describe('the noun’s own forms', () => {
  test.each([
    ['article:accusative:definite:masculine', junge, ['den Jungen']],
    ['article:dative:indefinite:masculine', junge, ['einem Jungen']],
    ['article:genitive:definite:masculine', junge, ['des Jungen']],
    ['article:dative:definite:plural', junge, ['den Jungen', 'den Jungs', 'den Jungens']],
    ['article:accusative:indefinite:masculine', name, ['einen Namen']],
    ['article:genitive:definite:masculine', name, ['des Namens']],
    ['article:genitive:indefinite:masculine', name, ['eines Namens']],
    ['article:accusative:indefinite:neuter', herz, ['ein Herz']],
    ['article:dative:definite:neuter', herz, ['dem Herzen', 'dem Herz']],
    ['article:genitive:indefinite:neuter', herz, ['eines Herzens', 'eines Herzes']],
  ])('%s of a noun with special forms', (pattern, noun, accepted) => {
    expect(answers(pattern, noun)).toEqual(accepted)
  })

  test('a noun fits only the patterns of its gender, and the plural', () => {
    expect(patternKeys.filter((key) => answers(key, frau)).every((key) => /:(feminine|plural)$/.test(key))).toBe(true)
    expect(patternKeys.filter((key) => answers(key, frau))).toHaveLength(12)
  })

  test('a plural-only noun fits the plural patterns, a singular-only one its gender’s', () => {
    expect(new Set(patternKeys.filter((key) => answers(key, leute)).map((key) => key.split(':')[3]))).toEqual(new Set(['plural']))
    expect(answers('article:dative:indefinite:plural', leute)).toEqual(['keinen Leuten'])
    expect(new Set(patternKeys.filter((key) => answers(key, obst)).map((key) => key.split(':')[3]))).toEqual(new Set(['neuter']))
  })

  test('a noun lacking the case, or its nominative, is not asked it', () => {
    const noDative = { ...mann, forms: { ...mann.forms, singular: { ...mann.forms.singular, dative: null } } }
    const noNominative = { ...mann, forms: { ...mann.forms, singular: { ...mann.forms.singular, nominative: ' ' } } }

    expect(answers('article:dative:definite:masculine', noDative)).toBeNull()
    expect(answers('article:accusative:definite:masculine', noDative)).toEqual(['den Mann'])
    expect(answers('article:dative:definite:masculine', noNominative)).toBeNull()
  })

  test('a noun with two genders is asked in the one its question shows', () => {
    const trueffel = patternNoun(1, 'der', ['der Trüffel / die Trüffel', 'den Trüffel / die Trüffel', 'dem Trüffel / der Trüffel', 'des Trüffels / der Trüffel'], null)

    expect(askPattern('article:genitive:definite:masculine', trueffel)).toMatchObject({ accepted: ['des Trüffels'], question: { noun: 'der Trüffel' } })
    expect(answers('article:dative:indefinite:masculine', trueffel)).toEqual(['einem Trüffel'])
  })

  test('a noun declined like an adjective: the form after ein is its own, and the bare one no answer', () => {
    const bestes = patternNoun(
      2,
      'das',
      ['Bestes / das Beste / ein Bestes', 'Bestes / das Beste / ein Bestes', 'Bestem / dem Besten / einem Besten', 'Besten / des Besten / eines Besten'],
      null,
    )
    const variable = patternNoun(3, 'die', ['die Variable / Variable / eine Variable', 'die Variable / Variable / eine Variable', 'der Variable / Variabler / der Variablen / einer Variablen', 'der Variable / Variabler / der Variablen / einer Variablen'], null)

    expect(answers('article:accusative:definite:neuter', bestes)).toEqual(['das Beste'])
    expect(answers('article:accusative:indefinite:neuter', bestes)).toEqual(['ein Bestes'])
    expect(answers('article:dative:indefinite:neuter', bestes)).toEqual(['einem Besten'])
    // Both dative forms after der are listed, so both are right after einer.
    expect([...answers('article:dative:indefinite:feminine', variable)!].sort()).toEqual(['einer Variable', 'einer Variablen'])
  })

  test('a name or language that mostly goes without an article is not asked', () => {
    const englisch = patternNoun(4, 'das', ['(das) Englisch / das Englische', '(das) Englisch / das Englische', '(dem) Englisch / dem Englischen', '(des) Englisch / des Englischen'], null)

    expect(patternKeys.filter((key) => answers(key, englisch))).toEqual([])
  })
})
