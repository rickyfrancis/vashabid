import { describe, expect, test } from 'vitest'

import { fixtureLetters } from '../fixture'
import { studyCheckRequest } from './grader'
import { studyGradeOf, studySchema, type StudyVerdict } from './verdict'

const text = 'Sehr geehrte Damen und Herren,\n\nmeine Heizung ist kaput, weil ich bin krank.\n\nMit freundlichen Grüßen\nAda'
const why = { english: 'Why.', german: 'Warum.' }
const judged = (level: string) => ({ level, quotes: ['meine Heizung ist kaput'], reason: why })
const answer = (changes: Record<string, unknown> = {}) => ({
  aboutTask: true,
  communication: judged('B1'),
  correctness: judged('A2-good'),
  corrections: [{ better: 'weil ich krank bin', importance: 'high', quote: 'weil ich bin krank', why }],
  good: why,
  next: why,
  task: judged('B1'),
  vocabulary: judged('B1'),
  ...changes,
})

describe('the check of a letter written after a study letter (#264)', () => {
  test('needs what is good and what comes next, and quotes from the letter', () => {
    expect(studySchema(text).safeParse(answer()).success).toBe(true)
    expect(studySchema(text).safeParse(answer({ good: undefined })).success).toBe(false)
    expect(studySchema(text).safeParse(answer({ next: { english: 'Why.', german: ' ' } })).success).toBe(false)
    expect(studySchema(text).safeParse(answer({ corrections: [{ better: 'x', importance: 'low', quote: 'steht nicht da', why }] })).success).toBe(false)
  })

  test('gets its points from the table of letter practice: B1 from 15', () => {
    const grade = studyGradeOf(answer() as StudyVerdict)
    expect(grade).toMatchObject({ good: why, level: 'B1', max: 20, next: why, points: 15 })
    expect(studyGradeOf(answer({ correctness: judged('A2') }) as StudyVerdict)).toMatchObject({ level: 'A2', points: 14 })
    expect(studyGradeOf(answer({ aboutTask: false }) as StudyVerdict)).toMatchObject({ points: 0, zero: 'other-topic' })
  })

  test('is asked for with the task and the letter alone: nothing of the study letter is sent', () => {
    const [letter] = fixtureLetters
    const request = studyCheckRequest(letter, text)
    expect(request.purpose).toBe('grading')
    expect(request.data.map(({ name }) => name)).toEqual(['situation', 'points', 'letter'])
    const sent = JSON.stringify([request.data, request.instructions])
    for (const { german } of [...letter.opening, ...letter.sections.flatMap(({ sentences }) => sentences), ...letter.closing]) expect(sent).not.toContain(german)
    expect(request.instructions).toMatch(/Other ideas, other reasons, another order of the points/)
  })
})
