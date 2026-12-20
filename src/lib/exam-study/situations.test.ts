import { describe, expect, test } from 'vitest'

import { chooseCandidates, isRepeat, registerShares, type Candidate, type TaskText } from './situations'

const candidate = (situation: string, changes: Partial<Candidate> = {}): Candidate => ({
  points: ['Grund', 'Wann', 'Wo', 'Frage'],
  recipient: 'Frau Berger',
  register: 'formal',
  situation,
  topic: 'wohnen',
  ...changes,
})
const text = (situation: string, points: string[] = ['Grund', 'Wann', 'Wo', 'Frage']): TaskText => ({ points, situation })
const heating = 'Die Heizung in Ihrer Wohnung ist seit drei Tagen kaputt. Schreiben Sie an Ihre Vermieterin, Frau Berger.'

describe('a repeated task', () => {
  const points = ['Was kaputt ist', 'Seit wann', 'Bitte um Reparatur', 'Frage nach dem Termin']

  test('is the same task in other words, the same words, or a renamed copy', () => {
    expect(isRepeat(text(heating, points), text(heating, points))).toBe(true)
    expect(isRepeat(text(heating, points), text('Die Heizung in Ihrer Wohnung ist seit einer Woche kaputt! Schreiben Sie an Ihre Vermieterin Frau Berger.', points))).toBe(true)
    // A renamed copy: other recipient and wording around, the same trouble and the same four points.
    expect(isRepeat(text(heating, points), text('Seit drei Tagen funktioniert die Heizung in Ihrer Wohnung nicht. Schreiben Sie an Ihren Vermieter, Herrn Costa.', points))).toBe(true)
  })

  test('is not another task of the same topic', () => {
    expect(isRepeat(text(heating, points), text('Ihr Nachbar feiert jeden Abend laut Musik. Schreiben Sie an Ihren Nachbarn, Herrn Costa.'))).toBe(false)
    expect(isRepeat(text(heating, points), text('Sie suchen eine neue Wohnung und möchten eine Besichtigung vereinbaren. Schreiben Sie an den Makler.'))).toBe(false)
  })

  test('is not a task that shares only what every letter to neighbours has: the birthday and the move', () => {
    const birthday = text('Sie feiern Ihren Geburtstag und möchten Ihre Nachbarn einladen. Schreiben Sie an Ihre Nachbarn.', ['Warum Sie schreiben', 'Wann die Feier ist', 'Wo die Feier ist', 'Bitte um Rücksicht wegen der Musik'])
    const move = text('Sie ziehen nächsten Monat um und möchten Ihre Nachbarn informieren. Schreiben Sie an Ihre Nachbarn.', ['Warum Sie schreiben', 'Wann der Umzug ist', 'Wo Sie neu wohnen', 'Bitte um Verständnis wegen des Lärms'])
    expect(isRepeat(birthday, move)).toBe(false)
  })
})

describe('the situations that are kept', () => {
  const nachbar = candidate('Ihr Nachbar feiert jeden Abend laut Musik. Schreiben Sie an Ihren Nachbarn, Herrn Costa.', { register: 'informal' })
  const arzt = candidate('Sie haben nächste Woche einen Termin beim Arzt, aber Sie sind verreist. Schreiben Sie an die Praxis.', { topic: 'gesundheit' })

  test('drop one that repeats a letter task, and one that repeats another candidate, and keep the first of those', () => {
    const kept = chooseCandidates([candidate(heating), candidate(heating.replace('drei Tagen', 'zwei Tagen')), nachbar, arzt], { count: 10, taken: [text('Sie wohnen in einem Haus ohne Heizung. Die Heizung ist kaputt in Ihrer Wohnung! Schreiben Sie an die Vermieterin Berger.')] })
    expect(kept.kept.map(({ situation }) => situation)).toEqual([nachbar.situation, arzt.situation])
    expect(kept.dropped).toEqual([
      { reason: 'repeats a letter task', situation: heating },
      { reason: 'repeats a letter task', situation: heating.replace('drei Tagen', 'zwei Tagen') },
    ])
  })

  test('are as many as were asked for, in the order given, with the shares of the registers: mostly formal', () => {
    // Two tasks are both formal: the informal one is left for another run, though it came first.
    expect(chooseCandidates([nachbar, arzt, candidate(heating)], { count: 2, taken: [] }).kept.map(({ topic }) => topic)).toEqual(['gesundheit', 'wohnen'])
  })

  test('fill from another register when one has too few candidates', () => {
    const informal = [nachbar, candidate('Sie wollen mit Ihrem Freund ins Kino gehen. Schreiben Sie ihm eine Nachricht.', { register: 'informal' })]
    expect(chooseCandidates([...informal, arzt], { count: 3, taken: [] }).kept).toHaveLength(3)
  })

  test('drop a repeat of an earlier candidate by saying so', () => {
    const { dropped, kept } = chooseCandidates([candidate(heating), candidate(heating.replace('drei Tagen', 'zwei Tagen'))], { count: 10, taken: [] })
    expect(kept).toHaveLength(1)
    expect(dropped).toEqual([{ reason: 'repeats another candidate', situation: heating.replace('drei Tagen', 'zwei Tagen') }])
  })
})

describe('the shares of the registers', () => {
  test.each([
    [10, { formal: 7, informal: 1, 'semi-formal': 2 }],
    [15, { formal: 10, informal: 2, 'semi-formal': 3 }],
    [5, { formal: 3, informal: 1, 'semi-formal': 1 }],
    [2, { formal: 2, informal: 0, 'semi-formal': 0 }],
    [1, { formal: 1, informal: 0, 'semi-formal': 0 }],
  ])('for %i tasks are %j', (count, shares) => {
    expect(registerShares(count)).toEqual(shares)
  })

  test('always add up, with at least one formal', () => {
    for (let count = 1; count <= 40; count += 1) {
      const { formal, informal, 'semi-formal': semi } = registerShares(count)
      expect(formal + informal + semi).toBe(count)
      expect(formal).toBeGreaterThanOrEqual(1)
    }
  })
})
