import { describe, expect, test, vi } from 'vitest'

import { fireEvent, screen } from '@/test/render'
import { ExercisePlayer } from './exercise-player'
import { exerciseOf, renderExercise } from './test-support'
import type { GrammarExerciseSetViewModel } from './view-model'

const sets: GrammarExerciseSetViewModel[] = [
  {
    exercises: [
      exerciseOf({ id: 1, instructions: 'Fill in the article.', prompt: 'Ich sehe ___ Wolf.' }),
      exerciseOf({
        answers: [{ accepted: ['den'] }],
        exerciseType: 'multiple-choice',
        id: 2,
        options: ['der', 'den'],
        prompt: 'Ich habe __________ Termin vergessen.',
      }),
    ],
    set: 'cas_03_01_fib',
  },
  {
    exercises: [
      exerciseOf({
        answers: [{ accepted: ['kann'] }],
        exerciseType: 'mark-words',
        id: 3,
        prompt: 'Ich kann kommen.',
      }),
    ],
    set: 'zum_41735',
  },
]

describe('ExercisePlayer', () => {
  test('starts with the first exercise of the first set', () => {
    renderExercise(<ExercisePlayer sets={sets} />)

    expect(screen.getByRole('heading', { name: 'Exercises' })).toBeInTheDocument()
    expect(screen.getByText('Set 1 of 2 · Exercise 1 of 2')).toBeInTheDocument()
    expect(screen.getByText('Fill in the article.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous exercise' })).toBeDisabled()
  })

  test('goes set by set, in order, each exercise with the player for its type', () => {
    renderExercise(<ExercisePlayer sets={sets} />)

    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    expect(screen.getByText('Set 1 of 2 · Exercise 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Choose the answer' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    expect(screen.getByText('Set 2 of 2 · Exercise 1 of 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'kann' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Next exercise' })).toBeDisabled()
    expect(screen.getByText('You have reached the last exercise of this topic.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Previous exercise' }))
    expect(screen.getByText('Set 1 of 2 · Exercise 2 of 2')).toBeInTheDocument()
  })

  test('moves focus to the new exercise, so a screen reader starts there', () => {
    renderExercise(<ExercisePlayer sets={sets} />)

    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))

    expect(screen.getByText('Set 1 of 2 · Exercise 2 of 2')).toHaveFocus()
  })

  test('a new exercise starts fresh', () => {
    renderExercise(<ExercisePlayer sets={sets} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'der' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous exercise' }))

    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveValue('')
  })

  test('reports each result, for the grammar path to keep', () => {
    const onResult = vi.fn()
    renderExercise(<ExercisePlayer onResult={onResult} sets={sets} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'den' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(onResult).toHaveBeenCalledWith({ correct: true, exerciseId: 1, given: { blanks: ['den'] }, grading: 'exact', items: [true] })
  })
})

describe('ExercisePlayer on the grammar path', () => {
  test("shows each exercise's last result", () => {
    renderExercise(<ExercisePlayer lastResults={{ 1: 'wrong', 2: 'right' }} sets={sets} />)

    expect(screen.getByText('Last time: not right')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    expect(screen.getByText('Last time: right')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    expect(screen.queryByText(/Last time/)).not.toBeInTheDocument()
  })

  test('can be played again from the first exercise once the last is reached', () => {
    renderExercise(<ExercisePlayer sets={sets} />)
    expect(screen.queryByRole('button', { name: 'Start again' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))

    expect(screen.getByText('Set 1 of 2 · Exercise 1 of 2')).toHaveFocus()
  })

  test('says so when results are not kept', () => {
    renderExercise(<ExercisePlayer notice="Your results are not kept." sets={sets} />)

    expect(screen.getByText('Your results are not kept.')).toBeInTheDocument()
  })

  test('hands each result on', () => {
    const onResult = vi.fn()
    renderExercise(<ExercisePlayer onResult={onResult} sets={sets} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'den' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(onResult).toHaveBeenCalledWith({ correct: true, exerciseId: 1, given: { blanks: ['den'] }, grading: 'exact', items: [true] })
  })

  test("credits each exercise's author, and links a page that shows the answer only once it is answered", () => {
    const tatoeba = {
      author: 'Tatoeba contributors; gap-fill made by Wörter',
      license: 'CC BY 2.0 FR',
      url: 'https://tatoeba.org/sentences/show/967155',
      urlShowsAnswer: true,
    }
    const answers = [{ accepted: ['Tage'] }]
    const credited = [
      exerciseOf({ answers, credit: tatoeba, id: 1, prompt: 'Es bleiben nur noch zwei ___.' }),
      exerciseOf({ id: 2 }),
    ]
    renderExercise(<ExercisePlayer sets={[{ exercises: credited, set: 'gen_noun-plural' }]} />)
    const sourcePage = () => screen.queryByRole('link', { name: 'Source page (opens in a new tab)' })

    expect(screen.getByTestId('exercise-credit')).toHaveTextContent(
      /Author: Tatoeba contributors; gap-fill made by Wörter.*License: CC BY 2.0 FR/,
    )
    expect(sourcePage()).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'Tag' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(sourcePage()).toHaveAttribute('href', tatoeba.url)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(sourcePage()).not.toBeInTheDocument()

    // An exercise of our own has no credit.
    fireEvent.click(screen.getByRole('button', { name: 'Next exercise' }))
    expect(screen.queryByTestId('exercise-credit')).not.toBeInTheDocument()
  })
})
