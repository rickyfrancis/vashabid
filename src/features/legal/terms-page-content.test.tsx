import { describe, expect, test, vi } from 'vitest'

import { screen } from '@/test/render'
import { TermsPageContent } from './terms-page-content'
import { renderIn } from './test-support'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))

describe('the terms of use', () => {
  test.each([
    ['en', 'You can read the German content without an account', 'Sign up with an email address', 'You need an account to use it', 'Accounts on this site are by invitation'],
    ['bn', 'জার্মান বিষয়বস্তু পড়তে অ্যাকাউন্ট লাগে না', 'ইমেইল ঠিকানা দিয়ে সাইন আপ করুন', 'সাইটটি ব্যবহার করতে অ্যাকাউন্ট লাগে', 'এই সাইটে অ্যাকাউন্ট শুধু আমন্ত্রণের মাধ্যমে'],
  ] as const)('say how this site is open (%s)', (locale, everybody, signUp, members, invited) => {
    const said = (settings: Record<string, string>) => {
      for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value)
      const { container, unmount } = renderIn(locale, <TermsPageContent />)
      vi.unstubAllEnvs()
      const text = container.textContent ?? ''
      unmount()
      return [everybody, signUp, members, invited].map((sentence) => text.includes(sentence))
    }

    expect(said({})).toEqual([true, true, false, false])
    expect(said({ SIGNUP: 'invitation' })).toEqual([true, false, false, true])
    expect(said({ MEMBERS_ONLY: 'true' })).toEqual([false, false, true, true])
  })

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
