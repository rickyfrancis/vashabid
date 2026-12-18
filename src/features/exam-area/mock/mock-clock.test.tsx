import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import { fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { MockClock } from './mock-clock'

const clock = (left: number, locale: 'bn' | 'en' = 'en') => (
  <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages}>
    <MockClock left={left} section="lesen" />
  </NextIntlClientProvider>
)
const said = () => screen.getByRole('status').textContent

/** The clock of a section (#151): seen all the time, said aloud on request and at 5 and 1 minutes left, never every second. */
describe('the clock of a section', () => {
  test('shows the time left, and says it only when asked', () => {
    const { rerender } = render(clock(12 * 60_000 + 500))

    expect(screen.getByRole('timer', { name: 'Time left in Lesen' })).toHaveTextContent('12:01')
    expect(said()).toBe('')
    rerender(clock(11 * 60_000))
    expect(said()).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'How much time is left?' }))
    expect(said()).toBe('11 minutes left.')
  })

  test('says when 5 minutes and when 1 minute are left, once each', () => {
    const { rerender } = render(clock(5 * 60_000 + 1000))
    rerender(clock(5 * 60_000 - 200))
    expect(said()).toBe('5 minutes left.')
    rerender(clock(4 * 60_000))
    expect(said()).toBe('5 minutes left.')
    rerender(clock(59_000))
    expect(said()).toBe('1 minute left.')
  })

  test('a page opened with less than 5 minutes left says nothing until asked', () => {
    render(clock(3 * 60_000))
    expect(said()).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'How much time is left?' }))
    expect(said()).toBe('3 minutes left.')
  })

  test('in Bangla, with the German name of the section', () => {
    render(clock(90_000, 'bn'))
    expect(screen.getByRole('timer')).toHaveAccessibleName(/Lesen/)
    fireEvent.click(screen.getByRole('button'))
    expect(said()).toMatch(/১/)
  })
})

test('beside a clock the page shows already, only the question and its answer', () => {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <MockClock left={7 * 60_000} section="schreiben" shown={false} />
    </NextIntlClientProvider>,
  )
  expect(screen.queryByRole('timer')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'How much time is left?' }))
  expect(screen.getByRole('status')).toHaveTextContent('7 minutes left.')
})
