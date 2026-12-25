import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import type { LoginFormState } from '@/features/auth/types'

vi.mock('@/features/auth/actions', () => ({ login: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}))

const { actionState } = vi.hoisted(() => ({ actionState: { current: { status: 'idle' } as LoginFormState } }))
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return { ...actual, useActionState: () => [actionState.current, vi.fn(), false] }
})

import { SignInForm } from './sign-in-form'

function show(state: LoginFormState = { status: 'idle' }, props: Partial<React.ComponentProps<typeof SignInForm>> = {}, locale: 'bn' | 'en' = 'en') {
  actionState.current = state
  return render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <SignInForm offersReset next="/en/exams/dtz-b1" {...props} />
    </NextIntlClientProvider>,
  )
}

describe('SignInForm', () => {
  test('tells password managers which field is which', () => {
    show()
    expect(screen.getByLabelText('Email').getAttribute('autocomplete')).toBe('username')
    expect(screen.getByLabelText('Email').getAttribute('type')).toBe('email')
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('current-password')
  })

  test('shows and hides the password', () => {
    show()
    const field = screen.getByLabelText('Password')
    expect(field.getAttribute('type')).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(field.getAttribute('type')).toBe('text')
    expect(screen.getByRole('button', { name: 'Show password' }).getAttribute('aria-pressed')).toBe('true')
  })

  test('keeps the return address', () => {
    const { container } = show()
    expect(container.querySelector('input[name="next"]')?.getAttribute('value')).toBe('/en/exams/dtz-b1')
  })

  test('links each error to its field and sums them up on top', () => {
    show({ fieldErrors: { email: 'errorEmailInvalid' }, status: 'invalid', values: { email: 'x' } })
    const field = screen.getByLabelText('Email')
    const error = document.getElementById(field.getAttribute('aria-describedby')!.split(' ').pop()!)
    expect(error?.textContent).toContain('Enter a valid email address.')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    // Said once: the focus that moves to it says it, so it is no alert besides (#184).
    expect(screen.queryByRole('alert')).toBeNull()
    const summary = screen.getByRole('group', { name: 'Fix this to go on' })
    expect(document.activeElement).toBe(summary)
    expect(document.getElementById(summary.getAttribute('aria-describedby')!)?.textContent).toContain('Enter a valid email address.')
    expect(summary.textContent).toContain('Enter a valid email address.')
    expect(screen.getByRole('link', { name: 'Enter a valid email address.' }).getAttribute('href')).toBe(`#${field.id}`)
  })

  test('an empty password is said at its field and in the summary', () => {
    show({ fieldErrors: { password: 'errorInvalidCredentials' }, status: 'invalid', values: { email: 'x@example.com' } })
    const field = screen.getByLabelText('Password')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toBe('Enter your password.')
    expect(screen.getByRole('link', { name: 'Enter your password.' }).getAttribute('href')).toBe(`#${field.id}`)
    expect(field.getAttribute('maxlength')).toBe('200')
  })

  test('says the same for every failed sign-in, with the pause, as a notice', () => {
    show({ status: 'invalid-credentials', values: { email: 'x@example.com' } })
    expect(screen.getByTestId('login-error').textContent).toMatch(/do not match an account/)
    expect(screen.getByTestId('login-error').textContent).toMatch(/pauses for 10 minutes/)
    expect(within(screen.getByTestId('login-error')).getByRole('alert')).toBeTruthy()
  })

  test('leads to a new password only where the site can send a link', () => {
    const { unmount } = show()
    expect(screen.getByRole('link', { name: 'Forgot your password?' }).getAttribute('href')).toBe('/forgot-password')
    unmount()
    show({ status: 'idle' }, { offersReset: false })
    expect(screen.queryByRole('link', { name: 'Forgot your password?' })).toBeNull()
  })

  test('has Bangla texts', () => {
    show({ status: 'idle' }, {}, 'bn')
    expect(screen.getByTestId('login-submit').textContent).toBe(bn.Auth.loginSubmit)
  })
})
