import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type { LoginFormState } from './types'

const { login } = vi.hoisted(() => ({ login: vi.fn() }))

vi.mock('./actions', () => ({ login }))

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}))

const { actionState } = vi.hoisted(() => ({
  actionState: { current: { status: 'idle' } as LoginFormState },
}))

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return {
    ...actual,
    useActionState: () => [actionState.current, vi.fn(), false],
  }
})

import { LoginForm } from './login-form'

function renderForm({
  locale = 'en',
  offersReset,
  state = { status: 'idle' } as LoginFormState,
}: { locale?: 'bn' | 'en'; offersReset?: boolean; state?: LoginFormState } = {}) {
  actionState.current = state

  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'bn' ? bnMessages : enMessages}
    >
      <LoginForm offersReset={offersReset} />
    </NextIntlClientProvider>,
  )
}

describe('LoginForm', () => {
  test('leads to a new password only where the site can send a link', () => {
    const { unmount } = renderForm({ offersReset: true })
    expect(screen.getByRole('link', { name: 'Forgot your password?' }).getAttribute('href')).toBe('/forgot-password')
    unmount()

    renderForm()
    expect(screen.queryByRole('link', { name: 'Forgot your password?' })).toBeNull()
  })

  test('asks only for an email and a password', () => {
    renderForm()

    expect(screen.getByRole('textbox', { name: 'Email' })).toBeRequired()
    expect(screen.getByLabelText('Password')).toBeRequired()
  })

  test('reports a failed sign-in without naming which half was wrong', () => {
    renderForm({
      state: { status: 'invalid-credentials', values: { email: 'x@y.com' } },
    })

    const alert = screen.getByTestId('login-error')

    expect(alert).toHaveAttribute('role', 'alert')
    expect(alert).toHaveTextContent(
      'That email and password do not match an account.',
    )
    // An unknown email, a wrong password, a suspended account and a locked one
    // all look the same, so the form cannot be used to confirm who has an
    // account here.
    expect(screen.getByRole('textbox', { name: 'Email' })).not.toHaveAttribute(
      'aria-invalid',
    )
  })

  test('tells every failed sign-in that signing in pauses after several wrong tries, with the way to a new password (#166)', () => {
    renderForm({
      offersReset: true,
      state: { status: 'invalid-credentials', values: { email: 'x@y.com' } },
    })

    const alert = screen.getByTestId('login-error')
    expect(alert).toHaveTextContent('After several wrong tries, signing in pauses for 10 minutes.')
    expect(within(alert).getByRole('link', { name: 'Set a new password' })).toHaveAttribute('href', '/forgot-password')
  })

  test('offers no new password in the message where the site sends no email', () => {
    renderForm({
      state: { status: 'invalid-credentials', values: { email: 'x@y.com' } },
    })

    expect(screen.getByTestId('login-error')).toHaveTextContent('After several wrong tries, signing in pauses for 10 minutes.')
    expect(within(screen.getByTestId('login-error')).queryByRole('link')).toBeNull()
  })

  test('keeps the email after a failure so only the password is retyped', () => {
    renderForm({
      state: {
        status: 'invalid-credentials',
        values: { email: 'rifat@example.com' },
      },
    })

    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue(
      'rifat@example.com',
    )
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  test('surfaces the rate limit separately from bad credentials', () => {
    renderForm({
      state: { status: 'rate-limited', values: { email: 'x@y.com' } },
    })

    expect(screen.getByTestId('login-error')).toHaveTextContent(
      'That is a lot of attempts in a short time. Please try again in a few minutes.',
    )
  })

  test('renders the failure message in Bangla for a Bangla reader', () => {
    renderForm({
      locale: 'bn',
      state: { status: 'invalid-credentials', values: { email: 'x@y.com' } },
    })

    expect(screen.getByTestId('login-error')).toHaveTextContent(
      'এই ইমেইল ও পাসওয়ার্ড কোনো অ্যাকাউন্টের সঙ্গে মিলছে না। কয়েকবার ভুল চেষ্টার পর সাইন ইন ১০ মিনিটের জন্য বন্ধ থাকে।',
    )
  })

  test('offers a way to the signup page', () => {
    renderForm()

    expect(
      screen.getByRole('link', { name: 'Create an account' }),
    ).toHaveAttribute('href', '/signup')
  })

  test('has no honeypot, because a bot gains nothing from a login form', () => {
    const { container } = renderForm()

    expect(container.querySelector('input[name="website"]')).toBeNull()
  })
})
