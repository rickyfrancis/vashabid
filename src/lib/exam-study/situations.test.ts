import { describe, expect, test } from 'vitest'

import { chooseCandidates, isRepeat, type Candidate } from './situations'

const candidate = (situation: string, changes: Partial<Candidate> = {}): Candidate => ({
  points: ['Grund', 'Wann', 'Wo', 'Frage'],
  recipient: 'Frau Berger',
  register: 'formal',
  situation,
  topic: 'wohnen',
  ...changes,
})
const heating = 'Die Heizung in Ihrer Wohnung ist seit drei Tagen kaputt. Schreiben Sie an Ihre Vermieterin, Frau Berger.'

describe('a repeated situation', () => {
  test('is the same task in other words, or the same words', () => {
    expect(isRepeat(heating, heating)).toBe(true)
    expect(isRepeat(heating, 'Die Heizung in Ihrer Wohnung ist seit einer Woche kaputt! Schreiben Sie an Ihre Vermieterin Frau Berger.')).toBe(true)
  })

  test('is not another task of the same topic', () => {
    expect(isRepeat(heating, 'Ihr Nachbar feiert jeden Abend laut Musik. Schreiben Sie an Ihren Nachbarn, Herrn Costa.')).toBe(false)
    expect(isRepeat(heating, 'Sie suchen eine neue Wohnung und möchten eine Besichtigung vereinbaren. Schreiben Sie an den Makler.')).toBe(false)
  })
})

describe('the situations that are kept', () => {
  const nachbar = candidate('Ihr Nachbar feiert jeden Abend laut Musik. Schreiben Sie an Ihren Nachbarn, Herrn Costa.', { register: 'informal' })
  const arzt = candidate('Sie haben nächste Woche einen Termin beim Arzt, aber Sie sind verreist. Schreiben Sie an die Praxis.', { topic: 'gesundheit' })

  test('drop one that repeats a letter task, and one that repeats another candidate, and keep the first of those', () => {
    const kept = chooseCandidates([candidate(heating), candidate(heating.replace('drei Tagen', 'zwei Tagen')), nachbar, arzt], { count: 10, taken: ['Sie wohnen in einem Haus ohne Heizung. Die Heizung ist kaputt in Ihrer Wohnung! Schreiben Sie an die Vermieterin Berger.'] })
    expect(kept.kept.map(({ situation }) => situation)).toEqual([nachbar.situation, arzt.situation])
    expect(kept.dropped).toEqual([
      { reason: 'repeats a letter task', situation: heating },
      { reason: 'repeats a letter task', situation: heating.replace('drei Tagen', 'zwei Tagen') },
    ])
  })

  test('are as many as were asked for, in the order given', () => {
    expect(chooseCandidates([nachbar, arzt, candidate(heating)], { count: 2, taken: [] }).kept.map(({ topic }) => topic)).toEqual(['wohnen', 'gesundheit'])
  })

  test('drop a repeat of an earlier candidate by saying so', () => {
    const { dropped, kept } = chooseCandidates([candidate(heating), candidate(heating.replace('drei Tagen', 'zwei Tagen'))], { count: 10, taken: [] })
    expect(kept).toHaveLength(1)
    expect(dropped).toEqual([{ reason: 'repeats another candidate', situation: heating.replace('drei Tagen', 'zwei Tagen') }])
  })
})
