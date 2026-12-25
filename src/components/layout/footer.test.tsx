import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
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
    ['en', enMessages, 'About this site', ['Sources and licenses', 'Privacy policy', 'Legal notice (Impressum)', 'Terms of use']],
    ['bn', bnMessages, 'এই সাইট সম্পর্কে', ['উৎস ও লাইসেন্স', 'গোপনীয়তা নীতি', 'আইনি তথ্য (Impressum)', 'ব্যবহারের শর্ত']],
  ] as const)('links to the sources, the privacy policy, the legal notice and the terms (%s)', (locale, messages, label, names) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <Footer />
      </NextIntlClientProvider>,
    )
    const links = within(screen.getByRole('navigation', { name: label })).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [names[0], '/sources'],
      [names[1], '/privacy'],
      [names[2], '/legal-notice'],
      [names[3], '/terms'],
    ])
  })

  test.each([
    ['/', 'Vashabid. Home'],
    ['/exams/lid', 'Vashabid. Exam overview'],
  ])('leads home from the logo, to %s (#213)', (home, name) => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <Footer home={home} />
      </NextIntlClientProvider>,
    )

    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(home)
  })
})
