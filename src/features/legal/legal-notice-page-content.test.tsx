import { describe, expect, test, vi } from 'vitest'

import { screen } from '@/test/render'
import { LegalNoticePageContent } from './legal-notice-page-content'
import { operator, renderIn } from './test-support'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))

const missing = {
  bn: 'এই সাইটের পরিচালনাকারী এখনও নাম, ঠিকানা ও ইমেইল ঠিকানা দেননি।',
  en: 'The operator of this site has not entered their name, address and email address yet.',
}

describe('the legal notice', () => {
  test('names the operator with the postal address and an email link', () => {
    renderIn('en', <LegalNoticePageContent operator={operator} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Legal notice (Impressum)' })).toBeInTheDocument()
    for (const line of ['Erika Mustermann', 'Example Street 1', '12345 Example Town', 'Germany']) {
      expect(screen.getByText(line)).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'contact@example.com' })).toHaveAttribute('href', 'mailto:contact@example.com')
    expect(screen.queryByText(missing.en)).not.toBeInTheDocument()
  })

  test.each(['en', 'bn'] as const)('says that the details are missing, and makes none up (%s)', (locale) => {
    renderIn(locale, <LegalNoticePageContent operator={null} />)

    expect(screen.getByText(missing[locale])).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /@/ })).not.toBeInTheDocument()
  })

  test('says when it was last changed, and which language applies', () => {
    const { unmount } = renderIn('en', <LegalNoticePageContent operator={null} />)
    expect(screen.getByText(/^Last changed on/)).toHaveTextContent('Last changed on December 17, 2026.')
    expect(screen.getByText(/Where the two differ, the English text applies/)).toBeInTheDocument()
    unmount()

    renderIn('bn', <LegalNoticePageContent operator={null} />)
    expect(screen.getByText(/সর্বশেষ পরিবর্তন/)).toHaveTextContent('সর্বশেষ পরিবর্তন: ১৭ ডিসেম্বর, ২০২৬।')
    expect(screen.getByText(/দুটির মধ্যে পার্থক্য থাকলে ইংরেজি লেখাটিই প্রযোজ্য/)).toBeInTheDocument()
  })

  test('links to the sources of the content', () => {
    renderIn('en', <LegalNoticePageContent operator={operator} />)
    expect(screen.getByRole('link', { name: 'sources page' })).toHaveAttribute('href', '/sources')
  })
})
