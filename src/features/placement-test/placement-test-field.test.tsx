import { NextIntlClientProvider } from 'next-intl'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { LearningOptionsFields } from '@/features/learning-options/learning-options-fields'
import { defaultLearningSetup } from '@/features/learning-options/options'
import { fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import type { PlacementTestState } from './types'

const { nextPlacementQuestion } = vi.hoisted(() => ({ nextPlacementQuestion: vi.fn() }))
vi.mock('./actions', () => ({ nextPlacementQuestion }))

const question = (number: number, headword: string): PlacementTestState => ({
  kind: 'question',
  number,
  question: { headword, options: ['house', 'tree', 'street', 'door'], wordId: number * 10 },
})
const suggestion: PlacementTestState = { batch: 12, kind: 'suggestion', wordsBefore: 1100 }

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})

const submitted = vi.fn()

beforeEach(() => {
  nextPlacementQuestion.mockReset()
  submitted.mockReset()
})

function fields({
  batchKind = 'starting' as 'current' | 'starting',
  locale = 'en' as 'bn' | 'en',
  saved = 1,
} = {}) {
  return (
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submitted()
        }}
      >
        <LearningOptionsFields batchKind={batchKind} batches={[1, 2, 3]} defaults={{ ...defaultLearningSetup, batch: saved }} />
      </form>
    </NextIntlClientProvider>
  )
}

const renderFields = (props?: Parameters<typeof fields>[0]) => render(fields(props))

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Not sure? Take a short test' }))
const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('the placement test beside the batch field', () => {
  test('asks question after question, and accepting fills in the batch and nothing else', async () => {
    nextPlacementQuestion
      .mockResolvedValueOnce(question(1, 'das Haus'))
      .mockResolvedValueOnce(question(2, 'der Baum'))
      .mockResolvedValueOnce(suggestion)
    renderFields()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Batch path/ }))

    open()
    const dialog = screen.getByRole('dialog', { name: 'Placement test' })
    expect(await within(dialog).findByText('das Haus')).toHaveAttribute('lang', 'de')
    expect(dialog).toHaveTextContent('Question 1 of at most 30')
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({ answers: [], stopped: false })

    choose('house')
    expect(await within(dialog).findByText('der Baum')).toBeInTheDocument()
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({
      answers: [{ choice: 'house', wordId: 10 }],
      stopped: false,
    })

    choose("I don't know")
    expect(await within(dialog).findByText('We suggest batch 12')).toBeInTheDocument()
    expect(dialog).toHaveTextContent('1,100 words come before it')
    expect(dialog).toHaveTextContent('count as known')
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({
      answers: [
        { choice: 'house', wordId: 10 },
        { choice: null, wordId: 20 },
      ],
      stopped: false,
    })

    const batch = screen.getByRole('combobox', { name: 'Starting batch' })
    expect(batch).toHaveValue('1')
    choose('Use batch 12')

    expect(screen.queryByRole('dialog')).toBeNull()
    // The list did not hold batch 12.
    expect(batch).toHaveValue('12')
    expect(batch).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Batch 12 is filled in. It applies once you save.')
    expect(screen.getByRole('checkbox', { name: /^Batch path/ })).toBeChecked()
    expect(submitted).not.toHaveBeenCalled()
  })

  test('stops early on request, with the answers so far', async () => {
    nextPlacementQuestion.mockResolvedValueOnce(question(1, 'das Haus')).mockResolvedValueOnce(suggestion)
    renderFields()
    open()
    await screen.findByText('das Haus')

    choose('Stop and see the suggestion')

    expect(await screen.findByText('We suggest batch 12')).toBeInTheDocument()
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({ answers: [], stopped: true })
  })

  test('closing changes nothing, and opening again goes on where the learner was', async () => {
    nextPlacementQuestion.mockResolvedValueOnce(question(1, 'das Haus'))
    renderFields()
    open()
    await screen.findByText('das Haus')
    choose('Close')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Starting batch' })).toHaveValue('1')
    open()
    expect(screen.getByRole('heading', { name: /das Haus/ })).toHaveFocus()
    expect(nextPlacementQuestion).toHaveBeenCalledTimes(1)
  })

  test('a question that does not arrive can be asked for again, with no answer lost', async () => {
    nextPlacementQuestion
      .mockResolvedValueOnce(question(1, 'das Haus'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(question(2, 'der Baum'))
    renderFields()
    open()
    await screen.findByText('das Haus')
    choose('house')
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus()

    choose('Try again')
    expect(await screen.findByText('der Baum')).toBeInTheDocument()
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({
      answers: [{ choice: 'house', wordId: 10 }],
      stopped: false,
    })
  })

  test('a question refused because the session has ended offers signing in in a new tab, with no answer lost', async () => {
    nextPlacementQuestion
      .mockResolvedValueOnce(question(1, 'das Haus'))
      .mockRejectedValueOnce(new Error('session-ended'))
      .mockResolvedValueOnce(question(2, 'der Baum'))
    renderFields()
    open()
    await screen.findByText('das Haus')
    choose('house')
    expect(await screen.findByRole('alert')).toHaveTextContent('You are not signed in any more.')
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')

    choose('Try again')
    expect(await screen.findByText('der Baum')).toBeInTheDocument()
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({ answers: [{ choice: 'house', wordId: 10 }], stopped: false })
  })

  test('answers the server no longer accepts start the test anew', async () => {
    nextPlacementQuestion
      .mockResolvedValueOnce({ kind: 'invalid' })
      .mockResolvedValueOnce(question(1, 'der Baum'))
    renderFields()
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('word list has changed')

    choose('Take the test again')
    expect(await screen.findByText('der Baum')).toBeInTheDocument()
    expect(nextPlacementQuestion).toHaveBeenLastCalledWith({ answers: [], stopped: false })
  })

  test('each new question takes the focus; a second click on an option does not answer it', async () => {
    let arrive: (result: PlacementTestState) => void = () => {}
    nextPlacementQuestion
      .mockResolvedValueOnce(question(1, 'das Haus'))
      .mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)))
    renderFields()
    open()
    await screen.findByText('das Haus')
    choose('house')
    choose('house')
    arrive(question(2, 'der Baum'))

    await waitFor(() => expect(screen.getByRole('heading', { name: /der Baum/ })).toHaveFocus())
    expect(nextPlacementQuestion).toHaveBeenCalledTimes(2)
  })

  test('the note that saving applies the batch goes once it is saved, or another one is chosen', async () => {
    nextPlacementQuestion.mockResolvedValue(suggestion)
    const { rerender } = renderFields()
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Use batch 12' }))
    expect(screen.getByRole('status')).toHaveTextContent('Batch 12')

    rerender(fields({ saved: 12 }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Starting batch' })).toHaveValue('12')

    rerender(fields())
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Use batch 12' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Starting batch' }), { target: { value: '2' } })
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Starting batch' })).toHaveValue('2')
  })

  test("suggests a visitor's current batch without talking of known words", async () => {
    nextPlacementQuestion.mockResolvedValueOnce(suggestion)
    renderFields({ batchKind: 'current' })
    open()

    expect(await screen.findByText('We suggest batch 12')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('1,100 words come before it.')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('known')
    choose('Use batch 12')
    expect(screen.getByRole('combobox', { name: 'Current batch' })).toHaveValue('12')
  })

  test('works in Bangla', async () => {
    nextPlacementQuestion.mockResolvedValueOnce(question(1, 'das Haus')).mockResolvedValueOnce(suggestion)
    renderFields({ locale: 'bn' })
    fireEvent.click(screen.getByRole('button', { name: 'নিশ্চিত নন? একটি ছোট পরীক্ষা দিন' }))
    await screen.findByText('das Haus')
    fireEvent.click(screen.getByRole('button', { name: 'জানি না' }))
    fireEvent.click(await screen.findByRole('button', { name: 'ব্যাচ 12 বেছে নিন' }))

    expect(screen.getByRole('combobox', { name: 'শুরুর ব্যাচ' })).toHaveValue('12')
  })
})
