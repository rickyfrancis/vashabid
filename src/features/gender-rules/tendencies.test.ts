import { describe, expect, test } from 'vitest'

import { genderTendencies, genderTendencyOf } from './tendencies'

describe('gender tendencies: the weaker endings (#280)', () => {
  test.each([
    ['Lehrer', '-er', 'der'],
    ['Käfig', '-ig', 'der'],
    ['Palast', '-ast', 'der'],
    ['Lampe', '-e', 'die'],
    ['Natur', '-ur', 'die'],
    ['Musik', '-ik', 'die'],
    ['Distanz', '-anz', 'die'],
    ['Auto', '-o', 'das'],
    ['Ergebnis', '-nis', 'das'],
    ['Thema', '-ma', 'das'],
  ])('%s ends in %s, often %s', (lemma, ending, article) => {
    expect(genderTendencyOf(lemma)).toMatchObject({ article, ending })
  })

  test.each(['Tisch', 'Ast', 'E'])('%s has none: no such ending, or nothing before it', (lemma) => {
    expect(genderTendencyOf(lemma)).toBeNull()
  })

  test('each names its article in its examples and another one in its exceptions', () => {
    for (const { article, ending, examples, exceptions, listWordExceptions, listWords } of genderTendencies) {
      const nouns = (list: readonly string[]) => list.map((noun) => noun.split(' '))
      expect(nouns(examples).every(([its, noun]) => its === article && noun.endsWith(ending.slice(1)))).toBe(true)
      expect(nouns(exceptions).every(([its, noun]) => its !== article && noun.endsWith(ending.slice(1)))).toBe(true)
      expect(exceptions.length > 0).toBe(listWordExceptions > 0)
      expect(listWordExceptions / listWords).toBeLessThan(0.5)
    }
  })
})
