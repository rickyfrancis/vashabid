import { describe, expect, test } from 'vitest'

import { tooShortVerdict } from './grade'
import { emptyPlan } from './letter'
import { toLetterView } from './service'

describe('a letter too short to be read, with points a person gave it (#260 review 3)', () => {
  test('has no estimate of an AI beside them: none was ever asked', () => {
    const personPoints = { notes: { communication: '', correctness: '', task: '', vocabulary: '' }, points: { communication: 3, correctness: 3, task: 3, vocabulary: 3 }, role: 'teacher' }
    const submission = { failure: null, id: 1, personPoints, plan: emptyPlan(), revision: 'r1', savedAt: 0, state: 'done', text: 'Hallo.', verdict: tooShortVerdict, version: 1 }
    const view = toLetterView(submission as never, () => [])!
    expect(view.personPoints).toMatchObject({ ai: null, points: 12 })
    expect(view.personPoints!.criteria.map(({ ai, difference }) => [ai, difference])).toEqual([[null, null], [null, null], [null, null], [null, null]])
  })
})
