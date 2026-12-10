import { describe, expect, test, vi } from 'vitest'

import { fireEvent, screen } from '@/test/render'
import { FillInExercise } from './fill-in-exercise'
import { MAX_ANSWER_LENGTH } from './grading'
import { exerciseOf, renderExercise } from './test-support'

const articles = exerciseOf({
  answers: [{ accepted: ['den'] }, { accepted: ['einen', 'keinen'] }],
  hint: 'Masculine nouns change in the accusative.',
  id: 11,
  instructions: 'Fill in the article.',
  prompt: 'Ich sehe ___ Wolf und ___ Hund.',
})

function fill(blank: number, value: string) {
  fireEvent.change(screen.getByRole('textbox', { name: `Blank ${blank}` }), { target: { value } })
}

describe('FillInExercise', () => {
  test('shows the instructions and one labelled input per blank, inside the prompt', () => {
    renderExercise(<FillInExercise exercise={articles} />)

    expect(screen.getByText('Fill in the article.')).toBeInTheDocument()
    expect(screen.getAllByRole('textbox')).toHaveLength(2)
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toBeInTheDocument()
    expect(screen.getByText(/Ich sehe/)).toBeInTheDocument()
    expect(screen.getByText(/Wolf und/)).toBeInTheDocument()
  })

  test('accepts the answer and its listed alternatives, trimmed', () => {
    const onResult = vi.fn()
    renderExercise(<FillInExercise exercise={articles} onResult={onResult} />)

    fill(1, ' den ')
    fill(2, 'keinen')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('All right!')
    expect(onResult).toHaveBeenCalledWith({
      correct: true,
      exerciseId: 11,
      given: { blanks: [' den ', 'keinen'] },
      grading: 'exact',
      items: [true, true],
    })
  })

  test('rejects anything else, case and umlauts included, and shows the answer for each wrong blank', () => {
    const onResult = vi.fn()
    renderExercise(<FillInExercise exercise={articles} onResult={onResult} />)

    fill(1, 'Den')
    fill(2, 'einen')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 right')
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('textbox', { name: 'Blank 2' })).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByText('Answer: den')).toBeInTheDocument()
    expect(onResult).toHaveBeenCalledWith({
      correct: false,
      exerciseId: 11,
      given: { blanks: ['Den', 'einen'] },
      grading: 'exact',
      items: [false, true],
    })
  })

  test('grades German as written: a missing umlaut is wrong', () => {
    renderExercise(<FillInExercise exercise={exerciseOf({ answers: [{ accepted: ['dürft'] }], prompt: 'ihr ___' })} />)

    fill(1, 'durft')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('0 of 1 right')
  })

  test('try again clears the feedback and keeps the answers to correct', () => {
    renderExercise(<FillInExercise exercise={articles} />)
    fill(1, 'Den')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(screen.queryByText('Answer: den')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveValue('Den')
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).not.toHaveAttribute('aria-invalid')
  })

  test('the answers are frozen once checked, so the verdict shown is always for what is written, until try again', () => {
    renderExercise(<FillInExercise exercise={articles} />)
    fill(1, 'den')
    fill(2, 'einen')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('All right!')
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveAttribute('readonly')
    expect(screen.getByRole('textbox', { name: 'Blank 2' })).toHaveAttribute('readonly')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(screen.getByRole('textbox', { name: 'Blank 1' })).not.toHaveAttribute('readonly')
    fill(1, 'Den')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 right')
  })

  test('a model answer freezes the learner\'s answer while the model is shown', () => {
    renderExercise(
      <FillInExercise
        exercise={exerciseOf({ answers: [{ accepted: ['Ich gehe heute nach Hause.'] }], grading: 'model-answer', prompt: '___' })}
      />,
    )
    fill(1, 'Heute ich gehe nach Hause.')
    fireEvent.click(screen.getByRole('button', { name: 'Show the model answer' }))

    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveAttribute('readonly')
  })

  test('shows the hint only on request', () => {
    renderExercise(<FillInExercise exercise={articles} />)

    expect(screen.queryByText('Masculine nouns change in the accusative.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show hint' }))

    expect(screen.getByText('Masculine nouns change in the accusative.')).toBeInTheDocument()
  })

  test('shows the word bank when the exercise has one', () => {
    renderExercise(<FillInExercise exercise={{ ...articles, options: ['klein', 'groß'] }} />)

    expect(screen.getByRole('list', { name: 'Word bank' })).toHaveTextContent(/klein.*groß/)
  })

  test('a blank takes at most as many characters as the server keeps; a model answer shows how many are used', () => {
    renderExercise(
      <FillInExercise
        exercise={exerciseOf({ answers: [{ accepted: ['Ich werde morgen kommen.'] }], grading: 'model-answer', prompt: '___' })}
      />,
    )
    const blank = screen.getByRole('textbox', { name: 'Blank 1' })

    expect(blank).toHaveAttribute('maxLength', String(MAX_ANSWER_LENGTH))
    fireEvent.change(blank, { target: { value: 'Ich komme morgen.' } })
    expect(blank).toHaveAccessibleDescription('17 / 200 characters')
  })

  test('an exactly graded blank takes the same number of characters, without a count', () => {
    renderExercise(<FillInExercise exercise={articles} />)

    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveAttribute('maxLength', String(MAX_ANSWER_LENGTH))
    expect(screen.queryByText(/characters/)).not.toBeInTheDocument()
  })

  test('a model-answer exercise shows the model to compare after answering, without a grade', () => {
    const onResult = vi.fn()
    renderExercise(
      <FillInExercise
        exercise={exerciseOf({
          answers: [{ accepted: ['Ich werde morgen kommen.'] }],
          grading: 'model-answer',
          id: 12,
          prompt: 'ich / morgen / kommen (future) ___',
        })}
        onResult={onResult}
      />,
    )

    expect(screen.queryByText('Ich werde morgen kommen.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check' })).not.toBeInTheDocument()
    fill(1, 'Ich komme morgen.')
    fireEvent.click(screen.getByRole('button', { name: 'Show the model answer' }))

    expect(screen.getByText('Ich werde morgen kommen.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Compare your answer with the model answer.')
    expect(screen.queryByText(/right/)).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).not.toHaveAttribute('aria-invalid')
    expect(onResult).toHaveBeenCalledWith({ exerciseId: 12, given: { blanks: ['Ich komme morgen.'] }, grading: 'model-answer' })
  })

  test('has Bangla UI text', () => {
    renderExercise(<FillInExercise exercise={articles} />, 'bn')

    expect(screen.getByRole('button', { name: 'মিলিয়ে দেখুন' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'ফাঁকা ঘর ১' })).toBeInTheDocument()
  })
})
