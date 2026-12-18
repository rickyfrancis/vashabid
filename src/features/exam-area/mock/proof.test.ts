import { describe, expect, test } from 'vitest'

import type { ExamTaskWithAnswers } from '@/features/exam/types'
import { proofOf } from './proof'

const explanation = (german: string) => ({ english: 'Because.', german })

function task(part: string, { bodies = [], explanations, turns = [] }: { bodies?: string[]; explanations: string[]; turns?: string[] }): ExamTaskWithAnswers {
  return {
    answers: explanations.map(() => 'a'),
    explanations: explanations.map(explanation),
    task: {
      items: explanations.map(() => ({ options: ['geehrte', 'liebe', 'geehrten'], prompt: null, type: 'choice' })),
      part,
      texts: bodies.map((body) => ({ body, heading: null })),
    },
    transcript: turns.length > 0 ? { place: null, speakers: [], turns: turns.map((text) => ({ speaker: 'a', text })) } : null,
  } as unknown as ExamTaskWithAnswers
}

describe('the sentence that proves an answer', () => {
  test('is the sentence of the text that holds what the explanation quotes', () => {
    const letter = task('lesen-3', {
      bodies: ['Die Heizung wird erneuert. Warmes Wasser haben Sie aber wie immer. Bitte sorgen Sie dafür, dass jemand da ist.'],
      explanations: ['Nur die Heizung fehlt: „warmes Wasser haben Sie aber wie immer“.', 'Nichts zitiert.'],
    })

    expect(proofOf(letter, 0)).toBeNull()
    expect(proofOf(task('lesen-3', { bodies: letter.task.texts.map(({ body }) => body), explanations: ['„Warmes Wasser haben Sie aber wie immer“'] }), 0)).toBe(
      'Warmes Wasser haben Sie aber wie immer.',
    )
    expect(proofOf(letter, 1)).toBeNull()
  })

  test('in Hören, the sentence of the transcript', () => {
    const heard = task('hoeren-1', { explanations: ['Sie sagt: „ab zehn Uhr“.'], turns: ['Guten Tag. Holen Sie es am Donnerstag ab zehn Uhr ab! Auf Wiederhören.'] })

    expect(proofOf(heard, 0)).toBe('Holen Sie es am Donnerstag ab zehn Uhr ab!')
  })

  test('in a letter with gaps, the sentence around the gap, with the right answer in it', () => {
    const gaps = task('lesen-5', { bodies: ['Sehr {{1}} Damen und Herren,\n\nich schreibe Ihnen heute.'], explanations: ['So beginnt ein Brief.'] })

    expect(proofOf(gaps, 0)).toBe('Sehr geehrte Damen und Herren,')
  })
})
