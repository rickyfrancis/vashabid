import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { PractisePageContent } from './practise-page-content'
import type { PractisedSpeakingTask } from './speaking/order'
import type { ListedWritingTask } from './writing/types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a data-router-link="" href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const show = (tasks: PractisedSpeakingTask[], locale: 'bn' | 'en' = 'en', letters: ListedWritingTask[] = []) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <PractisePageContent letters={letters} tasks={tasks} />
    </NextIntlClientProvider>,
  )

describe('the page Practise (#136)', () => {
  test('offers a task of each part, the first of the list, and all others', () => {
    show([
      { id: 5, part: 'sprechen-1', timesDone: 0, topic: 'person' },
      { id: 6, part: 'sprechen-2', timesDone: 0, topic: 'einkaufen' },
      { id: 4, part: 'sprechen-2', timesDone: 2, topic: 'arbeit' },
    ])

    expect(screen.getByRole('link', { name: 'Start: Sprechen Teil 1' })).toHaveAttribute('href', '/exam/practise/speaking/5')
    const photo = screen.getByRole('region', { name: /Sprechen Teil 2/ })
    expect(within(photo).getByRole('link', { name: 'Start: Sprechen Teil 2' })).toHaveAttribute('href', '/exam/practise/speaking/6')
    expect(within(photo).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['EinkaufenNot done yet', 'ArbeitDone on 2 days'])
    expect(within(screen.getByRole('region', { name: /Sprechen Teil 3/ })).getByText('There is no task for this part yet.')).toBeVisible()
  })

  test('offers the letter to go on with, and all others with what became of them (#140)', () => {
    show([], 'en', [
      { id: 8, isRetired: false, points: null, status: 'open', topic: 'wohnen' },
      { id: 7, isRetired: false, points: null, status: 'new', topic: 'arbeit' },
      { id: 9, isRetired: false, points: 16, status: 'done', topic: 'kinder' },
    ])

    const letters = screen.getByRole('region', { name: /^Schreiben/ })
    expect(within(letters).getByRole('link', { name: 'Go on: Schreiben' })).toHaveAttribute('href', '/exam/practise/writing/8')
    expect(within(letters).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'WohnenBegun',
      'ArbeitNot done yet',
      'Betreuung und Ausbildung der KinderDone · 16 of 20 points',
    ])
  })

  test('offers no task again that is given no more, but its letter can be read (#140)', () => {
    show([], 'en', [{ id: 8, isRetired: true, points: 12, status: 'done', topic: 'wohnen' }])
    const letters = screen.getByRole('region', { name: /^Schreiben/ })
    expect(within(letters).getAllByRole('link').map((link) => link.textContent)).toEqual(['WohnenDone · 12 of 20 points'])
  })

  test('without a letter task it says so (#140)', () => {
    show([])
    expect(screen.getByText(/^There are no letter tasks here yet/)).toBeVisible()
  })

  test.each([
    ['en', /^There are no speaking tasks here yet/],
    ['bn', /^এখানে এখনো কথা বলার কোনো টাস্ক নেই/],
  ] as const)('without any task it says so, and the official practice exams are still there (%s)', (locale, message) => {
    show([], locale)

    expect(screen.getByText(message)).toBeVisible()
    const official = screen.getByRole('link', { name: /g\.a\.s\.t|official|অফিসিয়াল/i })
    expect(official.getAttribute('href')).toMatch(/^https:\/\/www\.gast\.de\/.+dtz/)
    expect(official).toHaveAttribute('target', '_blank')
    expect(official.getAttribute('rel')).toContain('noopener')
  })

  test.each([
    ['en', 'Go to the recordings'],
    ['bn', 'রেকর্ডিং করতে যান'],
  ] as const)('the voice samples open as a page of their own, or the browser would not give them the microphone (%s)', (locale, name) => {
    show([], locale)
    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('href', `/${locale}/exam/voice-samples`)
    expect(link).not.toHaveAttribute('data-router-link')
  })
})
