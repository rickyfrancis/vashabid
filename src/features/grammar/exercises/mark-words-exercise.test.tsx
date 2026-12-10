import { describe, expect, test, vi } from 'vitest'

import { fireEvent, screen } from '@/test/render'
import { MarkWordsExercise } from './mark-words-exercise'
import { exerciseOf, renderExercise } from './test-support'

/**
 * "geht" twice: Wörter lists the words to mark in the prompt's order, so only
 * the first (geht … los) can be one; the second comes after "los".
 */
const separable = exerciseOf({
  answers: [{ accepted: ['steht'] }, { accepted: ['auf'] }, { accepted: ['geht'] }, { accepted: ['los'] }],
  exerciseType: 'mark-words',
  id: 41,
  instructions: 'Klick auf die 2 Teile der trennbaren Verben!',
  prompt: 'Sergio steht auf. Dann geht er los. Sergio geht ins Bad.',
})

const wordButtons = (text: string) => screen.getAllByRole('button', { name: new RegExp(`^${text}`) })

describe('MarkWordsExercise', () => {
  test('shows every word of the prompt as a toggle, punctuation as text', () => {
    renderExercise(<MarkWordsExercise exercise={separable} />)

    expect(wordButtons('Sergio')).toHaveLength(2)
    expect(wordButtons('geht')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: '.' })).not.toBeInTheDocument()
    expect(wordButtons('steht')[0]).toHaveAttribute('aria-pressed', 'false')
  })

  test('selecting a word marks it, selecting it again unmarks it', () => {
    renderExercise(<MarkWordsExercise exercise={separable} />)

    fireEvent.click(wordButtons('steht')[0])
    expect(wordButtons('steht')[0]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(wordButtons('steht')[0])
    expect(wordButtons('steht')[0]).toHaveAttribute('aria-pressed', 'false')
  })

  test('the right words marked is all right', () => {
    const onResult = vi.fn()
    renderExercise(<MarkWordsExercise exercise={separable} onResult={onResult} />)

    for (const button of [wordButtons('steht')[0], wordButtons('auf')[0], wordButtons('geht')[0], wordButtons('los')[0]]) {
      fireEvent.click(button)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('All right!')
    expect(onResult).toHaveBeenCalledWith({
      correct: true,
      exerciseId: 41,
      given: { marked: [1, 2, 4, 6] },
      grading: 'exact',
      items: [true, true, true, true],
    })
  })

  test('the same word in the wrong place is wrong; words not found are shown', () => {
    const onResult = vi.fn()
    renderExercise(<MarkWordsExercise exercise={separable} onResult={onResult} />)

    fireEvent.click(wordButtons('steht')[0])
    fireEvent.click(wordButtons('auf')[0])
    fireEvent.click(wordButtons('geht')[1])
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('2 of 4 words found')
    expect(screen.getByRole('status')).toHaveTextContent('1 word marked that should not be')
    expect(wordButtons('geht')[1]).toHaveAccessibleName('geht, marked, should not be')
    expect(wordButtons('geht')[0]).toHaveAccessibleName('geht, should be marked')
    expect(wordButtons('steht')[0]).toHaveAccessibleName('steht, marked, right')
    expect(onResult).toHaveBeenCalledWith({
      correct: false,
      exerciseId: 41,
      given: { marked: [1, 2, 8] },
      grading: 'exact',
      items: [true, true, false, false],
    })
  })

  test('every word to mark found but one too many is not right', () => {
    const onResult = vi.fn()
    renderExercise(<MarkWordsExercise exercise={separable} onResult={onResult} />)

    for (const button of [
      wordButtons('steht')[0],
      wordButtons('auf')[0],
      wordButtons('geht')[0],
      wordButtons('los')[0],
      wordButtons('Dann')[0],
    ]) {
      fireEvent.click(button)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('4 of 4 words found')
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ correct: false, items: [true, true, true, true] }))
  })

  test("where Wörter's order cannot tell two places apart, either counts", () => {
    const onResult = vi.fn()
    renderExercise(
      <MarkWordsExercise
        exercise={exerciseOf({
          answers: [{ accepted: ['kann'] }, { accepted: ['kommen'] }],
          exerciseType: 'mark-words',
          prompt: 'Ich kann heute kommen. Ich kann morgen kommen.',
        })}
        onResult={onResult}
      />,
    )

    fireEvent.click(wordButtons('kann')[1])
    fireEvent.click(wordButtons('kommen')[1])
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('All right!')
  })

  test('a word to mark is right as any of its accepted words, in its place in the prompt', () => {
    const onResult = vi.fn()
    renderExercise(
      <MarkWordsExercise
        exercise={exerciseOf({
          answers: [{ accepted: ['kann', 'darf'] }, { accepted: ['kommen'] }],
          exerciseType: 'mark-words',
          id: 43,
          prompt: 'Er kann oder darf kommen.',
        })}
        onResult={onResult}
      />,
    )

    fireEvent.click(wordButtons('darf')[0])
    fireEvent.click(wordButtons('kommen')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('All right!')
    expect(onResult).toHaveBeenCalledWith({ correct: true, exerciseId: 43, given: { marked: [3, 4] }, grading: 'exact', items: [true, true] })
  })

  test('an accepted word out of the prompt\'s order still does not count', () => {
    renderExercise(
      <MarkWordsExercise
        exercise={exerciseOf({
          answers: [{ accepted: ['kann'] }, { accepted: ['kommen', 'gehen'] }],
          exerciseType: 'mark-words',
          prompt: 'Er gehen kann kommen.',
        })}
      />,
    )

    fireEvent.click(wordButtons('gehen')[0])
    fireEvent.click(wordButtons('kann')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 words found. 1 word marked that should not be.')
  })
})
