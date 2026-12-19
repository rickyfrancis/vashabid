import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { render, screen } from '@/test/render'

vi.mock('@/features/auth/actions', () => ({ logout: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}))

import { SignOutConfirm } from './sign-out-confirm'

function show(locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <SignOutConfirm />
    </NextIntlClientProvider>,
  )
}

test('posts the sign-out with the locale, and staying only leads back', () => {
  const { container } = show()
  const form = container.querySelector('form')!
  expect(form.querySelector('input[name="locale"]')?.getAttribute('value')).toBe('en')
  expect(screen.getByRole('button', { name: 'Sign out' }).getAttribute('type')).toBe('submit')
  expect(screen.getByRole('link', { name: 'Stay signed in' }).getAttribute('href')).toBe('/')
})

test('Bangla', () => {
  show('bn')
  expect(screen.getByRole('button', { name: 'সাইন আউট' })).toBeTruthy()
})
