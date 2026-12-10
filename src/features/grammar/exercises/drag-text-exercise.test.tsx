import { describe, expect, test, vi } from 'vitest'

import { fireEvent, screen, within } from '@/test/render'
import { DragTextExercise } from './drag-text-exercise'
import { exerciseOf, renderExercise } from './test-support'

const modals = exerciseOf({
  answers: [{ accepted: ['darfst'] }, { accepted: ['dürft', 'darf'] }],
  exerciseType: 'drag-text',
  id: 31,
  instructions: 'Zieh die Wörter in die richtigen Felder!',
  options: ['darf', 'darfst', 'dürft'],
  prompt: 'du ___ ihr ___',
})

const word = (text: string) =>
  within(screen.getByRole('list', { name: 'Words to place' })).getByRole('button', { name: text })

describe('DragTextExercise', () => {
  test('shows the words to place and an empty blank for each gap', () => {
    renderExercise(<DragTextExercise exercise={modals} />)

    expect(within(screen.getByRole('list', { name: 'Words to place' })).getAllByRole('button')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Blank 1, empty' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Blank 2, empty' })).toBeInTheDocument()
  })

  test('a word is placed by choosing it and then a blank (keyboard and touch)', () => {
    renderExercise(<DragTextExercise exercise={modals} />)

    fireEvent.click(word('darfst'))
    expect(word('darfst')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Selected: darfst. Now choose a blank.')
    fireEvent.click(screen.getByRole('button', { name: 'Blank 1, empty' }))

    expect(screen.getByRole('button', { name: 'Blank 1: darfst' })).toBeInTheDocument()
    expect(word('darfst')).toHaveAttribute('aria-pressed', 'false')
  })

  test('a word can be dragged onto a blank', () => {
    renderExercise(<DragTextExercise exercise={modals} />)
    const data = new Map<string, string>()
    const dataTransfer = {
      getData: (type: string) => data.get(type) ?? '',
      setData: (type: string, value: string) => data.set(type, value),
    }

    fireEvent.dragStart(word('dürft'), { dataTransfer })
    fireEvent.dragOver(screen.getByRole('button', { name: 'Blank 2, empty' }), { dataTransfer })
    fireEvent.drop(screen.getByRole('button', { name: 'Blank 2, empty' }), { dataTransfer })

    expect(screen.getByRole('button', { name: 'Blank 2: dürft' })).toBeInTheDocument()
  })

  test('choosing a filled blank empties it', () => {
    renderExercise(<DragTextExercise exercise={modals} />)
    fireEvent.click(word('darf'))
    fireEvent.click(screen.getByRole('button', { name: 'Blank 1, empty' }))

    fireEvent.click(screen.getByRole('button', { name: 'Blank 1: darf' }))

    expect(screen.getByRole('button', { name: 'Blank 1, empty' })).toBeInTheDocument()
  })

  test('grades each blank exactly, accepting listed alternatives, and shows the answer of each wrong one', () => {
    const onResult = vi.fn()
    renderExercise(<DragTextExercise exercise={modals} onResult={onResult} />)
    fireEvent.click(word('darf'))
    fireEvent.click(screen.getByRole('button', { name: 'Blank 1, empty' }))
    fireEvent.click(word('darf'))
    fireEvent.click(screen.getByRole('button', { name: 'Blank 2, empty' }))

    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 right')
    expect(screen.getByText('Answer: darfst')).toBeInTheDocument()
    expect(onResult).toHaveBeenCalledWith({
      correct: false,
      exerciseId: 31,
      given: { blanks: ['darf', 'darf'] },
      grading: 'exact',
      items: [false, true],
    })
  })

  test('all blanks right is all right', () => {
    const onResult = vi.fn()
    renderExercise(<DragTextExercise exercise={modals} onResult={onResult} />)
    fireEvent.click(word('darfst'))
    fireEvent.click(screen.getByRole('button', { name: 'Blank 1, empty' }))
    fireEvent.click(word('dürft'))
    fireEvent.click(screen.getByRole('button', { name: 'Blank 2, empty' }))

    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('status')).toHaveTextContent('All right!')
    expect(onResult).toHaveBeenCalledWith({
      correct: true,
      exerciseId: 31,
      given: { blanks: ['darfst', 'dürft'] },
      grading: 'exact',
      items: [true, true],
    })
  })
})
