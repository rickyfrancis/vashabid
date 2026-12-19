import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { VocabularyControls } from '@/features/learning/vocabulary-controls'
import { LearningOptionsForm } from '@/features/learning-options/learning-options-form'
import { defaultLearningSetup } from '@/features/learning-options/options'
import { ReviewPageContent } from '@/features/learning/review-screen'
import { render, screen } from '@/test/render'
import { AccountMenu } from './account-menu'
import { LoginForm } from './login-form'
import { SignupLink, SignupProvider } from './signup-link'

vi.mock('./actions', () => ({ login: vi.fn(), logout: vi.fn() }))
vi.mock('@/features/learning/vocabulary-actions', () => ({ addToVocabulary: vi.fn() }))
vi.mock('@/features/learning-options/actions', () => ({ saveLearningOptions: vi.fn() }))
vi.mock('@/features/learning/review-actions', () => ({}))
vi.mock('@/features/learning/retired-words-actions', () => ({}))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))

function show(open: boolean, children: React.ReactNode, locale: 'bn' | 'en' = 'en') {
  const { unmount } = render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <SignupProvider open={open}>{children}</SignupProvider>
    </NextIntlClientProvider>,
  )
  return { hrefs: () => screen.queryAllByRole('link').map((link) => link.getAttribute('href')), unmount }
}

const places = {
  'the header': <AccountMenu key="a" linkClassName="" session={null} />,
  'a word page': <VocabularyControls key="b" slug="der-mann" status="visitor" />,
  'the sign-in form': <LoginForm key="c" />,
}

describe('where visitors are asked to sign up', () => {
  test.each(Object.entries(places))('%s leads to the sign-up page while the site takes sign-ups, and not otherwise', (_place, content) => {
    const open = show(true, content)
    expect(open.hrefs()).toContain('/signup')
    open.unmount()

    const { hrefs } = show(false, content)
    expect(hrefs()).not.toContain('/signup')
  })

  test.each(['en', 'bn'] as const)('nobody is told to sign up where nobody can (%s)', (locale) => {
    const word = { bn: /সাইন আপ/, en: /sign up/i }[locale]
    const texts = {
      'a word page': places['a word page'],
      'the learning options': <LearningOptionsForm batches={[1]} key="e" setup={defaultLearningSetup} signedIn={false} />,
      'the review': <ReviewPageContent key="f" preview={null} />,
    }
    for (const [place, content] of Object.entries(texts)) {
      for (const open of [true, false]) {
        const { unmount } = show(open, content, locale)
        expect([place, open, word.test(document.body.textContent ?? '')]).toEqual([place, open, open])
        unmount()
      }
    }
  })

  test('a closed one leads to signing in instead', () => {
    const { hrefs } = show(false, <SignupLink className="">Sign up</SignupLink>)

    expect(hrefs()).toEqual(['/login'])
    expect(screen.queryByText('Sign up')).toBeNull()
  })

  test.each([
    ['en', /by invitation.*a link by email to set your password, or a password from the person/],
    ['bn', /আমন্ত্রণের মাধ্যমে.*ইমেইল পাবেন, অথবা যিনি আমন্ত্রণ জানাচ্ছেন/],
  ] as const)('the sign-in form says that accounts are by invitation (%s)', (locale, text) => {
    show(false, <LoginForm />, locale)

    expect(screen.getByTestId('login-form')).toHaveTextContent(text)
  })

  test('no other code links to the page', () => {
    const linking = ['app', 'src']
      .flatMap((folder) => readdirSync(folder, { recursive: true }).map((file) => join(folder, String(file))))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|test-support/.test(file))
      .filter((file) => /['"`/]signup['"`?#]/.test(readFileSync(file, 'utf8').replace(/variant="signup"|\(['"]signup['"]\)/g, '')))

    expect(linking.sort()).toEqual([
      // No link: the frame's list of the pages that have no navigation (#172).
      'src/components/frame/shell-mode.tsx',
      // Sends whoever posts the form to a closed page there; which texts the page has.
      'src/features/auth/actions.ts',
      'src/features/auth/auth-page-content.tsx',
      'src/features/auth/signup-link.tsx',
    ])
  })
})
