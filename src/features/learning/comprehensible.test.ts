import { describe, expect, test } from 'vitest'

import { judgeSentence, sortSentences } from './comprehensible'

// "Ich gebe dir das Buch." — ich 1, geben 2, du 3, der 4 (das), Buch 5.
const ich = { end: 3, start: 0, word: 1 }
const gebe = { end: 8, start: 4, word: 2 }
const dir = { end: 12, start: 9, word: 3 }
const das = { end: 16, start: 13, word: 4 }
const buch = { end: 21, start: 17, word: 5 }
const sentence = [ich, gebe, dir, das, buch]

describe('judging a sentence on a word page (the word being learnt is the page’s word)', () => {
  test('every other word known: a comprehensible sentence, the page’s word is the new word', () => {
    expect(judgeSentence(sentence, new Set([1, 3, 4, 5]), 2)).toEqual({
      comprehensible: true,
      newWordTokens: [gebe],
      unknownTokens: [],
      unknownWords: 0,
    })
  })

  test('another word unknown: not comprehensible, its tokens marked and counted once per word', () => {
    // "Das Buch, das Buch!" — der (4) twice and Buch (5) twice; Buch is learnt, der unknown.
    const tokens = [
      { end: 3, start: 0, word: 4 },
      { end: 8, start: 4, word: 5 },
      { end: 13, start: 10, word: 4 },
      { end: 18, start: 14, word: 5 },
    ]
    expect(judgeSentence(tokens, new Set([1]), 5)).toEqual({
      comprehensible: false,
      newWordTokens: [tokens[1], tokens[3]],
      unknownTokens: [tokens[0], tokens[2]],
      unknownWords: 1,
    })
  })

  test('a word the list lacks (no link: a rare word or a name) is unknown, each such token one word', () => {
    // "Tom gibt Anna das Buch." — Tom and Anna link to no list word.
    const tom = { end: 3, start: 0, word: null }
    const gibt = { end: 8, start: 4, word: 2 }
    const anna = { end: 13, start: 9 }
    const tokens = [tom, gibt, anna, { end: 17, start: 14, word: 4 }, { end: 22, start: 18, word: 5 }]
    expect(judgeSentence(tokens, new Set([2, 4, 5]), 5)).toMatchObject({
      comprehensible: false,
      unknownTokens: [tom, anna],
      unknownWords: 2,
    })
  })

  test('a known page word is still the new word; a sentence without it is judged on its other words', () => {
    expect(judgeSentence(sentence, new Set([1, 2, 3, 4, 5]), 2)).toMatchObject({
      comprehensible: true,
      newWordTokens: [gebe],
    })
    expect(judgeSentence([ich, das], new Set([1, 4]), 2)).toEqual({
      comprehensible: true,
      newWordTokens: [],
      unknownTokens: [],
      unknownWords: 0,
    })
  })
})

describe('judging a reading sentence (no word fixed: the one unknown word is the new word)', () => {
  test('every word known: comprehensible, nothing new', () => {
    expect(judgeSentence(sentence, new Set([1, 2, 3, 4, 5]), null)).toEqual({
      comprehensible: true,
      newWordTokens: [],
      unknownTokens: [],
      unknownWords: 0,
    })
  })

  test('one unknown list word, however often it occurs: comprehensible, that word is the new word', () => {
    const again = { end: 26, start: 22, word: 5 }
    expect(judgeSentence([...sentence, again], new Set([1, 2, 3, 4]), null)).toEqual({
      comprehensible: true,
      newWordTokens: [buch, again],
      unknownTokens: [],
      unknownWords: 0,
    })
  })

  test('two unknown words: not comprehensible, both marked unknown, no new word', () => {
    expect(judgeSentence(sentence, new Set([1, 2, 3]), null)).toEqual({
      comprehensible: false,
      newWordTokens: [],
      unknownTokens: [das, buch],
      unknownWords: 2,
    })
  })

  test('a lone unknown word the list lacks cannot be the new word (it has no page to learn it from)', () => {
    const name = { end: 25, start: 22, word: null }
    expect(judgeSentence([...sentence, name], new Set([1, 2, 3, 4, 5]), null)).toEqual({
      comprehensible: false,
      newWordTokens: [],
      unknownTokens: [name],
      unknownWords: 1,
    })
  })
})

describe('sorting sentences by what the learner knows', () => {
  const judged = (comprehensible: boolean, unknownWords: number) => ({
    comprehensible,
    newWordTokens: [],
    unknownTokens: [],
    unknownWords,
  })

  test('comprehensible sentences first, then by unknown words; ties keep Wörter’s order', () => {
    const sentences = [
      { judgement: judged(false, 3), name: 'a' },
      { judgement: judged(true, 0), name: 'b' },
      { judgement: judged(false, 1), name: 'c' },
      { judgement: judged(false, 3), name: 'd' },
      { judgement: judged(true, 0), name: 'e' },
      { judgement: judged(false, 1), name: 'f' },
    ]
    expect(sortSentences(sentences).map((entry) => entry.name)).toEqual(['b', 'e', 'c', 'f', 'a', 'd'])
  })

  test('read sentences go after the unread ones of their group (comprehensible or not)', () => {
    const sentences = [
      { judgement: judged(true, 0), name: 'a', read: true },
      { judgement: judged(false, 2), name: 'b', read: false },
      { judgement: judged(true, 0), name: 'c', read: false },
      { judgement: judged(false, 1), name: 'd', read: true },
      { judgement: judged(false, 3), name: 'e', read: false },
    ]
    expect(sortSentences(sentences).map((entry) => entry.name)).toEqual(['c', 'a', 'b', 'e', 'd'])
  })

  test('a sentence that cannot be judged (no token links) keeps its place', () => {
    const sentences = [
      { judgement: judged(false, 2), name: 'a' },
      { judgement: null, name: 'b' },
      { judgement: judged(true, 0), name: 'c' },
      { judgement: null, name: 'd' },
      { judgement: judged(false, 1), name: 'e' },
    ]
    expect(sortSentences(sentences).map((entry) => entry.name)).toEqual(['c', 'b', 'e', 'd', 'a'])
  })
})
