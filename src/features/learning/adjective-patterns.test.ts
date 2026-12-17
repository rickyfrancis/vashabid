import { describe, expect, test } from 'vitest'

import { adjectivePatternKeys, askAdjectivePattern, type PatternAdjective } from './adjective-patterns'
import type { PatternNoun } from './patterns'
import { declined, dunkel, egal, gut, hoch, muede, rosa, teuer } from './test-support/pattern-adjectives'
import { frau, herz, junge, kind, leute, mann, obst, patternNoun } from './test-support/pattern-nouns'

// The grammar of adjective pattern cards (#95): the 48 patterns, what each
// asks of an adjective and a noun, and every answer that is right.

const answers = (pattern: string, noun: PatternNoun, adjective: PatternAdjective) =>
  askAdjectivePattern(pattern, noun, adjective)?.accepted ?? null

/** The question as the learner reads it. */
function read(pattern: string, noun: PatternNoun, adjective: PatternAdjective): null | string {
  const asked = askAdjectivePattern(pattern, noun, adjective)
  if (!asked) return null
  const { adjective: basicForm, article, introduction, noun: form } = asked.question
  return [introduction, article, '___', form, `(${basicForm})`].filter(Boolean).join(' ')
}

/** Every pattern with its question and answer for a regular noun and *gut*, in the order of introduction. */
const all = [
  ['adjective:weak:nominative:masculine', mann, 'das ist der ___ Mann', 'gute'],
  ['adjective:weak:nominative:feminine', frau, 'das ist die ___ Frau', 'gute'],
  ['adjective:weak:nominative:neuter', kind, 'das ist das ___ Kind', 'gute'],
  ['adjective:weak:nominative:plural', kind, 'das sind die ___ Kinder', 'guten'],
  ['adjective:weak:accusative:masculine', mann, 'für den ___ Mann', 'guten'],
  ['adjective:weak:accusative:feminine', frau, 'für die ___ Frau', 'gute'],
  ['adjective:weak:accusative:neuter', kind, 'für das ___ Kind', 'gute'],
  ['adjective:weak:accusative:plural', kind, 'für die ___ Kinder', 'guten'],
  ['adjective:weak:dative:masculine', mann, 'mit dem ___ Mann', 'guten'],
  ['adjective:weak:dative:feminine', frau, 'mit der ___ Frau', 'guten'],
  ['adjective:weak:dative:neuter', kind, 'mit dem ___ Kind', 'guten'],
  ['adjective:weak:dative:plural', kind, 'mit den ___ Kindern', 'guten'],
  ['adjective:weak:genitive:masculine', mann, 'wegen des ___ Mannes', 'guten'],
  ['adjective:weak:genitive:feminine', frau, 'wegen der ___ Frau', 'guten'],
  ['adjective:weak:genitive:neuter', kind, 'wegen des ___ Kindes', 'guten'],
  ['adjective:weak:genitive:plural', kind, 'wegen der ___ Kinder', 'guten'],
  ['adjective:mixed:nominative:masculine', mann, 'das ist ein ___ Mann', 'guter'],
  ['adjective:mixed:nominative:feminine', frau, 'das ist eine ___ Frau', 'gute'],
  ['adjective:mixed:nominative:neuter', kind, 'das ist ein ___ Kind', 'gutes'],
  ['adjective:mixed:nominative:plural', kind, 'das sind keine ___ Kinder', 'guten'],
  ['adjective:mixed:accusative:masculine', mann, 'für einen ___ Mann', 'guten'],
  ['adjective:mixed:accusative:feminine', frau, 'für eine ___ Frau', 'gute'],
  ['adjective:mixed:accusative:neuter', kind, 'für ein ___ Kind', 'gutes'],
  ['adjective:mixed:accusative:plural', kind, 'für keine ___ Kinder', 'guten'],
  ['adjective:mixed:dative:masculine', mann, 'mit einem ___ Mann', 'guten'],
  ['adjective:mixed:dative:feminine', frau, 'mit einer ___ Frau', 'guten'],
  ['adjective:mixed:dative:neuter', kind, 'mit einem ___ Kind', 'guten'],
  ['adjective:mixed:dative:plural', kind, 'mit keinen ___ Kindern', 'guten'],
  ['adjective:mixed:genitive:masculine', mann, 'wegen eines ___ Mannes', 'guten'],
  ['adjective:mixed:genitive:feminine', frau, 'wegen einer ___ Frau', 'guten'],
  ['adjective:mixed:genitive:neuter', kind, 'wegen eines ___ Kindes', 'guten'],
  ['adjective:mixed:genitive:plural', kind, 'wegen keiner ___ Kinder', 'guten'],
  ['adjective:strong:nominative:masculine', mann, 'das ist ___ Mann', 'guter'],
  ['adjective:strong:nominative:feminine', frau, 'das ist ___ Frau', 'gute'],
  ['adjective:strong:nominative:neuter', kind, 'das ist ___ Kind', 'gutes'],
  ['adjective:strong:nominative:plural', kind, 'das sind ___ Kinder', 'gute'],
  ['adjective:strong:accusative:masculine', mann, 'für ___ Mann', 'guten'],
  ['adjective:strong:accusative:feminine', frau, 'für ___ Frau', 'gute'],
  ['adjective:strong:accusative:neuter', kind, 'für ___ Kind', 'gutes'],
  ['adjective:strong:accusative:plural', kind, 'für ___ Kinder', 'gute'],
  ['adjective:strong:dative:masculine', mann, 'mit ___ Mann', 'gutem'],
  ['adjective:strong:dative:feminine', frau, 'mit ___ Frau', 'guter'],
  ['adjective:strong:dative:neuter', kind, 'mit ___ Kind', 'gutem'],
  ['adjective:strong:dative:plural', kind, 'mit ___ Kindern', 'guten'],
  // Not -es: wegen guten Wetters.
  ['adjective:strong:genitive:masculine', mann, 'wegen ___ Mannes', 'guten'],
  ['adjective:strong:genitive:feminine', frau, 'wegen ___ Frau', 'guter'],
  ['adjective:strong:genitive:neuter', kind, 'wegen ___ Kindes', 'guten'],
  ['adjective:strong:genitive:plural', kind, 'wegen ___ Kinder', 'guter'],
] as const

describe('the 48 adjective patterns', () => {
  test.each(all)('%s', (pattern, noun, question, answer) => {
    expect(read(pattern, noun, gut)).toBe(`${question} (gut)`)
    expect(answers(pattern, noun, gut)).toEqual([answer])

    const [, declension, grammaticalCase, gender] = pattern.split(':')
    expect(askAdjectivePattern(pattern, noun, gut)!.question).toMatchObject({ declension, grammaticalCase, plural: gender === 'plural' })
  })

  test('are introduced weak, mixed, strong; within each nominative, accusative, dative, genitive', () => {
    expect(adjectivePatternKeys).toEqual(all.map(([pattern]) => pattern))
  })

  test('a key that is no adjective pattern asks nothing', () => {
    for (const key of ['', 'article:dative:definite:masculine', 'adjective:dative:weak:masculine']) {
      expect(askAdjectivePattern(key, mann, gut)).toBeNull()
    }
  })

  test.each([
    [hoch, 'hoh'],
    [dunkel, 'dunkl'],
    [teuer, 'teur'],
  ])('a stem that changes is graded by the imported forms: $lemma', (adjective, stem) => {
    for (const [pattern, noun, , answer] of all) {
      expect(answers(pattern, noun, adjective), pattern).toEqual([answer.replace('gut', stem)])
    }
  })

  test('an adjective without a declension, or one standard German leaves undeclined, is never asked', () => {
    for (const [pattern, noun] of all) {
      for (const adjective of [egal, rosa, ...['leid', 'orange', 'pink', 'sexy', 'super'].map((lemma, at) => declined(at, lemma))]) expect(answers(pattern, noun, adjective)).toBeNull()
    }
  })
})

describe('the question never shows the ending', () => {
  const texts = (pattern: string, noun: PatternNoun, adjective: PatternAdjective) => {
    const { adjective: basicForm, article, introduction, noun: form } = askAdjectivePattern(pattern, noun, adjective)!.question
    return [basicForm, article, introduction, form].join(' ').split(' ')
  }

  test('no word of any of the 48 questions is an answer, nor is a strong question’s gender shown', () => {
    for (const [pattern, noun] of all) {
      for (const adjective of [gut, hoch, dunkel, teuer]) {
        for (const answer of answers(pattern, noun, adjective)!) expect(texts(pattern, noun, adjective), pattern).not.toContain(answer)
      }
      // der Mann would give guter away, das Kind gutes.
      if (pattern.includes(':strong:')) expect(askAdjectivePattern(pattern, noun, gut)!.question.article).toBeNull()
    }
  })

  test('an adjective whose basic form is the answer is not asked there, elsewhere it is', () => {
    expect(answers('adjective:weak:nominative:feminine', frau, muede)).toBeNull()
    expect(answers('adjective:strong:accusative:plural', kind, muede)).toBeNull()
    expect(answers('adjective:weak:dative:feminine', frau, muede)).toEqual(['müden'])
    expect(answers('adjective:mixed:nominative:masculine', mann, muede)).toEqual(['müder'])
  })

  test('a noun declined like an adjective is not asked: its own ending is the adjective’s (ein guter Beamter)', () => {
    const beamter = patternNoun(
      1,
      'der',
      ['Beamter / der Beamte / ein Beamter', 'Beamten / den Beamten / einen Beamten', 'Beamtem / dem Beamten / einem Beamten', 'Beamten / des Beamten / eines Beamten'],
      ['Beamte / die Beamten / keine Beamten', 'Beamte / die Beamten / keine Beamten', 'Beamten / den Beamten / keinen Beamten', 'Beamter / der Beamten / keiner Beamten'],
    )
    // Wörter lists only the forms after das, and ein Freie would be wrong.
    const freie = patternNoun(2, 'das', ['das Freie', 'das Freie', 'dem Freien', 'des Freien'], null)

    for (const noun of [beamter, freie]) expect(adjectivePatternKeys.filter((key) => answers(key, noun, gut))).toEqual([])
  })
})

describe('the noun', () => {
  const genders = (noun: PatternNoun) => new Set(adjectivePatternKeys.filter((key) => answers(key, noun, gut)).map((key) => key.split(':')[3]))

  test('fits the patterns of its gender and number, with its own forms', () => {
    expect(genders(leute)).toEqual(new Set(['plural']))
    expect(genders(obst)).toEqual(new Set(['neuter']))
    expect(read('adjective:weak:accusative:masculine', junge, gut)).toBe('für den ___ Jungen (gut)')
    expect(read('adjective:mixed:dative:neuter', herz, gut)).toBe('mit einem ___ Herzen (gut)')
    expect(read('adjective:strong:genitive:neuter', obst, gut)).toBe('wegen ___ Obstes (gut)')
  })

  test('stands in the usual dative where Wörter lists an old or a wrong form first', () => {
    const verb = patternNoun(5, 'das', ['das Verb', 'das Verb', 'dem Verbe / dem Verb', 'des Verbes / des Verbs'], null)
    const same = patternNoun(6, 'der', ['der Same', 'den Samen', 'dem Same / dem Samen', 'des Samens'], null)

    expect(read('adjective:mixed:dative:neuter', verb, gut)).toBe('mit einem ___ Verb (gut)')
    expect(read('adjective:weak:dative:masculine', same, gut)).toBe('mit dem ___ Samen (gut)')
  })

  test('without an article the genitive needs the noun’s -s: not wegen guten Jungen', () => {
    const chaos = patternNoun(3, 'das', ['das Chaos', 'das Chaos', 'dem Chaos', 'des Chaos'], null)

    expect(answers('adjective:strong:genitive:masculine', junge, gut)).toBeNull()
    expect(answers('adjective:strong:genitive:neuter', chaos, gut)).toBeNull()
    expect(answers('adjective:weak:genitive:masculine', junge, gut)).toEqual(['guten'])
    expect(answers('adjective:strong:genitive:plural', junge, gut)).toEqual(['guter'])
  })

  test('a name or language that mostly goes without an article is not asked', () => {
    const deutsch = patternNoun(4, 'das', ['(das) Deutsch', '(das) Deutsch', '(dem) Deutsch', '(des) Deutsch / (des) Deutschs'], null)

    expect(genders(deutsch)).toEqual(new Set())
  })
})

describe('the adjective’s cell', () => {
  const WEAK = 'adjective:weak:dative:masculine'
  const withCell = (cell: string): PatternAdjective => ({ ...dunkel, forms: { 'weak dative masculine': cell } })

  test('every listed alternative is right, with its article or without', () => {
    expect(answers(WEAK, mann, withCell('dem dunklen / dem dunkelen'))).toEqual(['dunklen', 'dunkelen'])
    expect(answers(WEAK, mann, withCell('dem dunklen/dunkeln'))).toEqual(['dunklen', 'dunkeln'])
    expect(answers(WEAK, mann, withCell('dunklen'))).toEqual(['dunklen'])
  })

  test.each(['', 'dem', 'dem ', 'dem sehr dunklen', 'den dunklen', 'dem dunklen / den dunklen', '(dem) dunklen', 'dem dunklen, dunkeln', '-'])(
    'one that can’t be split safely is not asked: "%s"',
    (cell) => {
      expect(answers(WEAK, mann, withCell(cell))).toBeNull()
    },
  )

  test.each(['unzählig', 'verschieden', 'zahllos'])('an adjective that says how many goes with the plural only: %s', (lemma) => {
    const adjective = declined(1188, lemma)

    expect(answers('adjective:mixed:dative:feminine', frau, adjective)).toBeNull()
    expect(answers('adjective:strong:dative:plural', frau, adjective)).toEqual([`${lemma}en`])
  })
})
