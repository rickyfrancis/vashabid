import { describe, expect, test, vi } from 'vitest'

import { fireEvent, screen } from '@/test/render'
import { MultipleChoiceExercise } from './multiple-choice-exercise'
import { exerciseOf, renderExercise } from './test-support'

const modals = exerciseOf({
  answers: [{ accepted: ['sollten', 'dürften'] }],
  exerciseType: 'multiple-choice',
  id: 21,
  instructions: 'Select the right form.',
  options: ['dürften', 'sollten', 'müssen'],
  prompt: '__________ wir uns jetzt umarmen?',
})

describe('MultipleChoiceExercise', () => {
  test('shows the prompt with its gap and the options as a radio group, in their order', () => {
    renderExercise(<MultipleChoiceExercise exercise={modals} />)

    expect(screen.getByText(/wir uns jetzt umarmen\?/)).toBeInTheDocument()
    const group = screen.getByRole('radiogroup', { name: 'Choose the answer' })
    expect(group).toBeInTheDocument()
    expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual([
      'dürften',
      'sollten',
      'müssen',
    ])
  })

  test('accepts the answer and the other right options it lists', () => {
    const onResult = vi.fn()
    renderExercise(<MultipleChoiceExercise exercise={modals} onResult={onResult} />)

    fireEvent.click(screen.getByRole('radio', { name: 'dürften' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('Right! dürften')
    expect(onResult).toHaveBeenCalledWith({ correct: true, exerciseId: 21, given: { choice: 'dürften' }, grading: 'exact', items: [true] })
  })

  test('rejects another option and names the answer', () => {
    const onResult = vi.fn()
    renderExercise(<MultipleChoiceExercise exercise={modals} onResult={onResult} />)

    fireEvent.click(screen.getByRole('radio', { name: 'müssen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('Not right. The answer is sollten.')
    expect(onResult).toHaveBeenCalledWith({ correct: false, exerciseId: 21, given: { choice: 'müssen' }, grading: 'exact', items: [false] })
  })

  test('asks for a choice before checking', () => {
    const onResult = vi.fn()
    renderExercise(<MultipleChoiceExercise exercise={modals} onResult={onResult} />)

    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('Choose an answer first.')
    expect(onResult).not.toHaveBeenCalled()
  })

  test('try again lets the learner choose again', () => {
    renderExercise(<MultipleChoiceExercise exercise={modals} />)
    fireEvent.click(screen.getByRole('radio', { name: 'müssen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('radio', { name: 'sollten' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(screen.getByRole('radio', { name: 'sollten' })).toBeEnabled()
  })
})
