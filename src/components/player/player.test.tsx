import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { fireEvent, render, screen } from '@/test/render'
import enMessages from '../../../messages/en.json'
import { AnswerKeys } from './answer-keys'
import { PlayerFrame } from './player-frame'
import { SaveState } from './save-state'
import { SplitPanes } from './split-panes'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const show = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {ui}
    </NextIntlClientProvider>,
  )

describe('the player frame', () => {
  test('names the part, says how far one is, and keeps the bars around the task', () => {
    show(
      <PlayerFrame answerBar={<button type="button">Check</button>} area="lesen" onLeave="/exam/practise" progress={{ done: 3, label: '3 of 5 answered', total: 5 }} title="Lesen Teil 2">
        <p>The task</p>
      </PlayerFrame>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Lesen Teil 2' })).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('progressbar', { name: '3 of 5 answered' })).toHaveAttribute('aria-valuenow', '3')
    expect(screen.getByRole('link', { name: 'Leave' })).toHaveAttribute('href', '/exam/practise')
    expect(screen.getByRole('button', { name: 'Check' })).toBeInTheDocument()
  })

  test('a way out that is not a page of its own is a button', () => {
    const leave = vi.fn()
    show(
      <PlayerFrame area="hoeren" onLeave={leave} title="Hören">
        <p />
      </PlayerFrame>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(leave).toHaveBeenCalled()
  })
})

describe('the save state', () => {
  test.each([['saving', 'Saving'], ['saved', 'Saved'], ['unsent', 'Not sent yet']] as const)('%s says %s', (state, text) => {
    show(<SaveState state={state} />)
    expect(screen.getByRole('status')).toHaveTextContent(text)
  })
})

describe('answer keys', () => {
  const options = [{ keyLabel: 'a', value: 'a', text: 'Anrufen.' }, { keyLabel: 'b', value: 'b', text: 'Bezahlen.' }]

  test('are one radio group, and give the value chosen', () => {
    const onChange = vi.fn()
    show(<AnswerKeys legend="2. Was tun?" onChange={onChange} options={options} value="a" />)
    expect(screen.getByRole('group', { name: '2. Was tun?' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'a Anrufen.' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'b Bezahlen.' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })

  test('after checking they say which was right and which was given', () => {
    show(<AnswerKeys disabled legend="1." options={[{ ...options[0], state: 'wrong' }, { ...options[1], state: 'correct' }]} value="a" />)
    expect(screen.getByRole('radio', { name: 'a Anrufen. (your answer, not right)' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'b Bezahlen. (right answer)' })).toBeDisabled()
  })
})

test('lets a keyboard scroll a text that has nothing to focus in it, under its own name', () => {
  show(
    <SplitPanes onPane={() => {}} pane="source" source={<p>Liebe Mieter</p>} sourceName="Text">
      <p>Frage</p>
    </SplitPanes>,
  )
  expect(screen.getByRole('group', { name: 'Text' })).toHaveAttribute('tabindex', '0')
})
