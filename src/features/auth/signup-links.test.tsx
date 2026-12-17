import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { VocabularyControls } from '@/features/learning/vocabulary-controls'
import { render, screen } from '@/test/render'
import { AccountMenu } from './account-menu'
import { LoginForm } from './login-form'
import { SignupLink, SignupProvider } from './signup-link'

vi.mock('./actions', () => ({ login: vi.fn(), logout: vi.fn() }))
vi.mock('@/features/learning/vocabulary-actions', () => ({ addToVocabulary: vi.fn() }))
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

  test('a closed one leads to signing in instead', () => {
    const { hrefs } = show(false, <SignupLink className="">Sign up</SignupLink>)

    expect(hrefs()).toEqual(['/login'])
    expect(screen.queryByText('Sign up')).toBeNull()
  })

  test.each([
    ['en', /by invitation/],
    ['bn', /আমন্ত্রণের মাধ্যমে/],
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
      // Sends whoever posts the form to a closed page there; which texts the page has.
      'src/features/auth/actions.ts',
      'src/features/auth/auth-page-content.tsx',
      'src/features/auth/signup-link.tsx',
    ])
  })
})
