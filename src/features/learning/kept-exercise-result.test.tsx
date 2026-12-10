import { describe, expect, test } from 'vitest'

import type { ExerciseResult } from '@/features/grammar/exercises/grading'
import { MarkWordsExercise } from '@/features/grammar/exercises/mark-words-exercise'
import { reportedResultOf } from '@/features/grammar/exercises/reported-result'
import { exerciseOf, renderExercise } from '@/features/grammar/exercises/test-support'
import { fireEvent, screen } from '@/test/render'
import { GrammarPathEngine } from './grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from './grammar-path-in-memory'
import { GrammarProgressService } from './grammar-progress-service'

const NOW = new Date('2026-12-10T10:00:00.000Z')

/** Wörter lists the words to mark in the prompt's order: steht … auf, geht … los. */
const separable = exerciseOf({
  answers: [{ accepted: ['steht'] }, { accepted: ['auf'] }, { accepted: ['geht'] }, { accepted: ['los'] }],
  exerciseType: 'mark-words',
  id: 41,
  prompt: 'Sergio steht auf. Dann geht er los. Sergio geht ins Bad.',
})

/** The answer a learner gives in the player, kept through the progress service as the topic page keeps it. */
async function playAndKeep(words: [string, number][]) {
  const reported: ExerciseResult[] = []
  renderExercise(<MarkWordsExercise exercise={separable} onResult={(result) => reported.push(result)} />)
  for (const [word, occurrence] of words) {
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${word}`) })[occurrence])
  }
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))

  const progress = new InMemoryGrammarProgress()
  const engine = new GrammarPathEngine({ grammar: new InMemoryGrammarIndex([]), progress })
  const service = new GrammarProgressService(
    () => engine,
    async (id) => (id === separable.id ? separable : null),
    async () => null,
    () => NOW,
  )
  expect(await service.recordResult(reportedResultOf(reported[0], '6f1c2b0e-8a4d-4c1e-9f3a-0b7d5e2a1c90'), { id: 7 })).toBe('kept')
  return progress.attemptsOf(7).map(({ attempt }) => attempt)
}

describe('an exercise result, from the player to the stored progress', () => {
  test('every word to mark found plus one wrong mark is kept as not right', async () => {
    const stored = await playAndKeep([
      ['steht', 0],
      ['auf', 0],
      ['geht', 0],
      ['los', 0],
      ['Dann', 0],
    ])

    expect(screen.getByRole('status')).toHaveTextContent('1 word marked that should not be')
    expect(stored).toEqual([expect.objectContaining({ correct: false, exerciseId: 41, grading: 'exact' })])
  })

  test('the right words, and only those, are kept as right', async () => {
    const stored = await playAndKeep([
      ['steht', 0],
      ['auf', 0],
      ['geht', 0],
      ['los', 0],
    ])

    expect(stored).toEqual([expect.objectContaining({ correct: true, exerciseId: 41, grading: 'exact' })])
  })
})
