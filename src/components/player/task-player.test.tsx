import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../messages/en.json'
import { InAnswerBar, InBar, TaskPlayer, useInPlayer } from './task-player'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const show = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {ui}
    </NextIntlClientProvider>,
  )

const Where = () => <p>{useInPlayer() ? 'in the player' : 'on a page'}</p>

describe('a task in the player', () => {
  test('sits in the frame, under the name of the part and with the way out', () => {
    show(
      <TaskPlayer area="schreiben" onLeave="/exams/dtz-b1/practise" title="Schreiben">
        <Where />
      </TaskPlayer>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Schreiben' })).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('link', { name: 'Leave' })).toHaveAttribute('href', '/exams/dtz-b1/practise')
    expect(screen.getByText('in the player')).toBeInTheDocument()
  })

  test('what a task puts in the bar and the answer bar arrives there', () => {
    const { container } = show(
      <TaskPlayer area="lid" title="Leben in Deutschland">
        <InBar><span>2 of 33</span></InBar>
        <InAnswerBar><button type="button">Check</button></InAnswerBar>
      </TaskPlayer>,
    )
    expect(container.querySelector('.ds-pl-bar')).toHaveTextContent('2 of 33')
    expect(container.querySelector('.ds-pl-answerbar')).toContainElement(screen.getByRole('button', { name: 'Check' }))
  })

  test('outside a player the bar holds nothing, and the actions stay where they are', () => {
    show(
      <div data-testid="page">
        <Where />
        <InBar><span>2 of 33</span></InBar>
        <InAnswerBar><button type="button">Check</button></InAnswerBar>
      </div>,
    )
    expect(screen.getByText('on a page')).toBeInTheDocument()
    expect(screen.queryByText('2 of 33')).not.toBeInTheDocument()
    expect(screen.getByTestId('page')).toContainElement(screen.getByRole('button', { name: 'Check' }))
  })
})
