import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { PractisePageContent } from './practise-page-content'
import type { PractisedSpeakingTask } from './speaking/order'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a data-router-link="" href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const show = (tasks: PractisedSpeakingTask[], locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <PractisePageContent tasks={tasks} />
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
