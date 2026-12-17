import { describe, expect, test, vi } from 'vitest'

import { screen } from '@/test/render'
import { TermsPageContent } from './terms-page-content'
import { renderIn } from './test-support'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))

describe('the terms of use', () => {
  test('cover what the site offers, accounts, use, licenses, mistakes, and changes and the end', () => {
    renderIn('en', <TermsPageContent />)

    expect(screen.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'What the site offers',
      'Accounts',
      'Acceptable use',
      'Content and licenses',
      'No guarantee',
      'Changes and end of the service',
    ])
    expect(screen.getByText(/Last changed on December 17, 2026\..*the English text applies/)).toBeInTheDocument()
  })

  test.each([
    ['en', { legal: 'legal notice', privacy: 'privacy policy', sources: 'sources page' }],
    ['bn', { legal: 'আইনি তথ্যে', privacy: 'গোপনীয়তা নীতিতে', sources: 'উৎসের পাতায়' }],
  ] as const)('lead to the legal notice, the privacy policy and the sources (%s)', (locale, names) => {
    renderIn(locale, <TermsPageContent />)

    expect(screen.getByRole('link', { name: names.legal })).toHaveAttribute('href', '/legal-notice')
    expect(screen.getByRole('link', { name: names.privacy })).toHaveAttribute('href', '/privacy')
    expect(screen.getByRole('link', { name: names.sources })).toHaveAttribute('href', '/sources')
  })
})
