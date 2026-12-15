import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { Footer } from './footer'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

describe('Footer', () => {
  test.each([
    ['en', enMessages, 'Sources and licenses'],
    ['bn', bnMessages, 'উৎস ও লাইসেন্স'],
  ] as const)('links to the sources page (%s)', (locale, messages, name) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <Footer />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/sources')
  })
})
