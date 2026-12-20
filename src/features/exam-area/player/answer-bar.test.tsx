import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import { fireEvent, render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { AnswerBar, AttemptSaveState } from './answer-bar'
import { Question } from './question'

const wrap = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={enMessages}>
    {ui}
  </NextIntlClientProvider>
)
const show = (ui: React.ReactNode) => {
  const view = render(wrap(ui))
  return { ...view, rerender: (next: React.ReactNode) => view.rerender(wrap(next)) }
}

test('Question: "Clear answer" clears the match answer, reports null and focuses the first radio', () => {
  const onAnswer = vi.fn()
  const item = { type: 'match', number: 3, prompt: 'Wer?', options: [] }
  const targets = { labels: ['A', 'B'] }

  show(
    <Question
      answer="a"
      disabled={false}
      item={item as never}
      onAnswer={onAnswer}
      targets={targets}
    />
  )

  const clear = screen.getByRole('button', { name: 'Clear answer' })
  expect(clear).toHaveAttribute('lang', 'en')

  fireEvent.click(clear)

  expect(onAnswer).toHaveBeenCalledWith(null)

  expect(screen.getAllByRole('radio')[0]).toHaveFocus()
})

test('AnswerBar (exam): "Hand in" asks for confirmation before ending', () => {
  const onEnd = vi.fn()
  const total = 2

  show(
    <AnswerBar
      answered={total}
      ending="no"
      isTimeUp={false}
      mayBeLate={null}
      mode="exam"
      onEnd={onEnd}
      sending="saved"
      total={total}
    />
  )

  const question = "Hand in this part? Answers can't be changed afterwards."

  fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))

  expect(onEnd).not.toHaveBeenCalled()
  expect(screen.getByText(question)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Hand in' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Keep working' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Keep working' }))

  expect(onEnd).not.toHaveBeenCalled()
  expect(screen.queryByText(question)).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))

  expect(onEnd).toHaveBeenCalledTimes(1)
})

test('AnswerBar (practice): "Check answers" ends immediately', () => {
  const onEnd = vi.fn()
  const total = 2

  show(
    <AnswerBar
      answered={total}
      ending="no"
      isTimeUp={false}
      mayBeLate={null}
      mode="practice"
      onEnd={onEnd}
      sending="saved"
      total={total}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))

  expect(onEnd).toHaveBeenCalledTimes(1)
  expect(
    screen.queryByText("Hand in this part? Answers can't be changed afterwards.")
  ).not.toBeInTheDocument()
})

test('AnswerBar: when time is up nothing is asked and no button is left', () => {
  show(<AnswerBar answered={2} ending="no" isTimeUp mayBeLate={null} mode="exam" onEnd={vi.fn()} sending="saved" total={2} />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('AnswerBar: the "Not saved yet" hint is announced via role=status', () => {
  show(
    <AnswerBar
      answered={1}
      ending="no"
      isTimeUp={false}
      mayBeLate={null}
      mode="exam"
      onEnd={vi.fn()}
      sending="failed"
      total={2}
    />
  )

  const hint = screen.getByText(/^Not saved yet/)
  const status = hint.getAttribute('role') === 'status' ? hint : hint.closest('[role="status"]')

  expect(status).not.toBeNull()
  expect(status).toHaveTextContent('Not saved yet')
})

test('AttemptSaveState: announces saving state changes through role=status', () => {
  const { rerender } = show(<AttemptSaveState isTimeUp={false} sending="saved" />)

  expect(screen.queryByText('Saved')).not.toBeInTheDocument()

  rerender(<AttemptSaveState isTimeUp={false} sending="saving" />)
  expect(screen.getByText('Saving')).toBeInTheDocument()

  rerender(<AttemptSaveState isTimeUp={false} sending="saved" />)
  expect(screen.getByText('Saved')).toBeInTheDocument()
  expect(screen.getByRole('status')).toBeEmptyDOMElement()

  rerender(<AttemptSaveState isTimeUp={false} sending="failed" />)
  expect(screen.getByRole('status')).toHaveTextContent('Not sent yet')

  rerender(<AttemptSaveState isTimeUp={false} sending="saving" />)
  expect(screen.getByRole('status')).toHaveTextContent('Not sent yet')

  rerender(<AttemptSaveState isTimeUp={false} sending="saved" />)
  expect(screen.getByRole('status')).toHaveTextContent('Saved')
})

test('AnswerBar: while handing in, the question says so on its button too', () => {
  const bar = (ending: 'no' | 'running') => <AnswerBar answered={2} ending={ending === 'no' ? 'no' : 'running'} isTimeUp={false} mayBeLate={null} mode="exam" onEnd={vi.fn()} sending="saved" total={2} />
  const { rerender } = show(bar('no'))
  fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))
  rerender(bar('running'))
  expect(screen.getByRole('button', { name: enMessages.ExamItems.handingIn })).toBeDisabled()
})

test('AnswerBar: where the bar above tells of a failed save, its own line is seen and not read out', () => {
  show(<AnswerBar answered={1} ending="no" isBarTelling isTimeUp={false} mayBeLate={null} mode="exam" onEnd={vi.fn()} sending="failed" total={2} />)
  expect(screen.getByText(/^Not saved yet/)).toBeVisible()
  expect(screen.getByText(/^Not saved yet/).closest('[role=status]')).toBeNull()
})

test('AnswerBar: the test of "Leben in Deutschland" is asked about as a test, not as a part', () => {
  show(<AnswerBar answered={33} ending="no" isTimeUp={false} mayBeLate={null} mode="exam" onEnd={vi.fn()} sending="saved" total={33} what="test" />)
  fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))
  expect(screen.getByText("Hand in the test? Answers can't be changed afterwards.")).toBeInTheDocument()
})

test('AnswerBar: when time runs out with the question open, it closes and the focus goes to what says so', () => {
  const bar = (isTimeUp: boolean) => <AnswerBar answered={1} ending="no" isTimeUp={isTimeUp} mayBeLate={null} mode="exam" onEnd={vi.fn()} sending="saved" total={2} />
  const { rerender } = show(bar(false))
  fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))
  expect(document.activeElement).toHaveTextContent('Hand in this part?')
  rerender(bar(true))
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(document.activeElement).not.toBe(document.body)
  expect(document.activeElement).toHaveTextContent('Time is up.')
})
