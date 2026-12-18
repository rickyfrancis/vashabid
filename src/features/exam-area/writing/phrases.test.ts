import { expect, test } from 'vitest'

import { letterPhrases } from './phrases'

const german = letterPhrases.flatMap(({ phrases }) => phrases.map(([phrase]) => phrase as string))

test('each way to address one woman is there for one man, whose ending differs', () => {
  for (const [woman, man] of [['Sehr geehrte Frau …,', 'Sehr geehrter Herr …,'], ['Liebe Frau …,', 'Lieber Herr …,']]) {
    expect(german).toContain(woman)
    expect(german).toContain(man)
  }
})

test('a beginning that moves the verb shows where it goes', () => {
  for (const word of ['Deshalb', 'Außerdem', 'Trotzdem']) expect(german.filter((phrase) => phrase.startsWith(word))).toEqual([expect.stringMatching(new RegExp(`^${word} \\p{Ll}+ ich …`, 'u'))])
})
