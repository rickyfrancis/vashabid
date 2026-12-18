import { describe, expect, test } from 'vitest'

import { generalTopicKeys, type LidTopic } from '@/features/exam/lid'
import { chooseTestQuestions, linesFor, NEW_QUESTION_CARDS_A_DAY, newQuestions, scoreOf } from './rules'
import type { ListedQuestion } from './types'

/** A random source that walks through fixed numbers, so a choice can be told in advance. */
const seeded = (seed = 1) => {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

let next = 1
const question = (topic: LidTopic, state: ListedQuestion['state'] = null): ListedQuestion => ({ id: next++, number: next, state, topic })

describe('choosing the questions of a test', () => {
  const general = generalTopicKeys.flatMap((topic) => Array.from({ length: 20 }, () => question(topic)))
  const state = Array.from({ length: 10 }, () => question('bundesland', 'bayern'))

  test('30 general questions spread over the topics, then 3 of the state, none twice', () => {
    const chosen = chooseTestQuestions(general, state, seeded())
    expect(chosen).toHaveLength(33)
    expect(new Set(chosen).size).toBe(33)
    const byId = new Map([...general, ...state].map((each) => [each.id, each]))
    const topics = chosen.slice(0, 30).map((id) => byId.get(id)!.topic)
    expect(topics).not.toContain('bundesland')
    // Seven topics: each has four or five of the thirty.
    for (const topic of generalTopicKeys) expect(topics.filter((each) => each === topic).length).toBeGreaterThanOrEqual(4)
    expect(chosen.slice(30).every((id) => byId.get(id)!.state === 'bayern')).toBe(true)
  })

  test('at random: another draw, another test', () => {
    expect(chooseTestQuestions(general, state, seeded(1))).not.toEqual(chooseTestQuestions(general, state, seeded(2)))
  })

  test('a topic with few questions gives what it has, and the others make up the thirty', () => {
    const few = [question('europa'), ...generalTopicKeys.filter((topic) => topic !== 'europa').flatMap((topic) => Array.from({ length: 10 }, () => question(topic)))]
    const chosen = chooseTestQuestions(few, state, seeded())
    expect(chosen.slice(0, 30)).toContain(few[0].id)
    expect(chosen).toHaveLength(33)
  })

  test('a smaller catalogue gives a smaller test: all it has', () => {
    const small = [question('staat'), question('recht')]
    expect(chooseTestQuestions(small, [], seeded()).sort()).toEqual(small.map(({ id }) => id).sort())
  })
})

describe('the score', () => {
  test('15 right of 33 pass, 17 also count for naturalisation', () => {
    expect(linesFor(33)).toEqual({ naturalisation: 17, pass: 15 })
    expect(scoreOf(33, 14)).toEqual({ naturalisation: false, passed: false, right: 14, total: 33 })
    expect(scoreOf(33, 15)).toEqual({ naturalisation: false, passed: true, right: 15, total: 33 })
    expect(scoreOf(33, 17)).toEqual({ naturalisation: true, passed: true, right: 17, total: 33 })
  })

  test('a test of a smaller catalogue has the lines in the same proportion, rounded up', () => {
    expect(linesFor(9)).toEqual({ naturalisation: 5, pass: 5 })
    expect(linesFor(11)).toEqual({ naturalisation: 6, pass: 5 })
  })
})

describe('new question cards', () => {
  const day = new Date('2026-12-18T00:00:00Z')
  const now = new Date('2026-12-18T09:00:00Z')
  const catalogue = [
    ...Array.from({ length: 8 }, () => question('staat')),
    ...Array.from({ length: 8 }, () => question('recht')),
    ...Array.from({ length: 3 }, () => question('bundesland', 'bayern')),
  ]

  test('ten a day, the topics in turn, the one with the fewest cards first, each in the order of the catalogue', () => {
    const had = [catalogue[0], catalogue[1]].map(({ id }) => ({ createdAt: new Date('2026-12-17T09:00:00Z'), question: id }))
    const chosen = newQuestions(catalogue, had, day)
    expect(chosen).toHaveLength(NEW_QUESTION_CARDS_A_DAY)
    const topics = chosen.map(({ topic }) => topic)
    // recht and bundesland have none, staat two: they come first, until bundesland has none left.
    expect(topics.slice(0, 4)).toEqual(['recht', 'bundesland', 'recht', 'bundesland'])
    expect(chosen.filter(({ topic }) => topic === 'staat')[0]).toBe(catalogue[2])
    expect(new Set(chosen.map(({ id }) => id)).size).toBe(10)
    expect(chosen.some(({ id }) => had.some(({ question: card }) => card === id))).toBe(false)
  })

  test('cards made today count against the ten; nothing is made twice', () => {
    const today = catalogue.slice(0, 7).map(({ id }) => ({ createdAt: now, question: id }))
    expect(newQuestions(catalogue, today, day)).toHaveLength(3)
    const all = catalogue.map(({ id }) => ({ createdAt: new Date('2026-12-01T00:00:00Z'), question: id }))
    expect(newQuestions(catalogue, all, day)).toEqual([])
  })
})
