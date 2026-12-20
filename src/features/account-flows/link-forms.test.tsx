import { deadLinkTexts } from '@/features/account-links/link-texts'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { render, screen } from '@/test/render'

vi.mock('@/features/auth/actions', () => ({ signup: vi.fn() }))
vi.mock('@/features/account-links/actions', () => ({
  acceptInvitation: vi.fn(),
  confirmAddress: vi.fn(),
  requestPasswordReset: vi.fn(),
  setNewPassword: vi.fn(),
}))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}))

const { actionState } = vi.hoisted(() => ({ actionState: { current: { status: 'idle' } as unknown } }))
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return { ...actual, useActionState: () => [actionState.current, vi.fn(), false] }
})

import { ConfirmAddressFlowForm } from './confirm-address-form'
import { DeadLinkNotice } from './dead-link-notice'
import { ForgotPasswordFlowForm } from './forgot-password-form'
import { NewPasswordFlowForm } from './new-password-form'
import { SignUpForm } from './sign-up-form'

function show(ui: React.ReactElement, state: unknown = { status: 'idle' }, locale: 'bn' | 'en' = 'en') {
  actionState.current = state
  return render(<NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>{ui}</NextIntlClientProvider>)
}

describe('SignUpForm', () => {
  test('tells password managers it is a new account', () => {
    show(<SignUpForm />)
    expect(screen.getByLabelText('Email').getAttribute('autocomplete')).toBe('username')
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('new-password')
    expect(screen.getByLabelText('Display name').getAttribute('autocomplete')).toBe('nickname')
  })

  test('hints stay tied to the field, and errors are summed up', () => {
    show(<SignUpForm />, { fieldErrors: { password: 'errorPasswordTooShort', email: 'errorEmailTaken' }, status: 'invalid', values: { displayName: 'A', email: 'a@example.com' } })
    expect(screen.getByLabelText('Password').getAttribute('aria-describedby')).toContain('error')
    expect(screen.getByRole('group', { name: 'Fix these 2 things to go on' }).textContent).toContain('Use at least 10 characters.')
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('a@example.com')
  })

  test('keeps the honeypot out of reach', () => {
    const { container } = show(<SignUpForm />)
    const trap = container.querySelector('input[tabindex="-1"]')
    expect(trap).not.toBeNull()
    expect(trap!.closest('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('ForgotPasswordFlowForm', () => {
  test('asks for the address and links back', () => {
    show(<ForgotPasswordFlowForm />)
    expect(screen.getByLabelText('Email').getAttribute('autocomplete')).toBe('username')
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/login')
  })

  test('says the same afterwards whether or not the address has an account', () => {
    show(<ForgotPasswordFlowForm />, { email: 'x@example.com', status: 'sent' })
    expect(screen.getByTestId('forgot-password-sent').textContent).toContain('If x@example.com has an account')
    expect(screen.queryByLabelText('Email')).toBeNull()
  })

  test('the confirmation that takes the place of the form gets the focus', () => {
    show(<ForgotPasswordFlowForm />, { email: 'x@example.com', status: 'sent' })
    expect(document.activeElement).toBe(screen.getByTestId('forgot-password-sent'))
    // Said once: by the focus, not also by a live region around it.
    expect(screen.getByTestId('forgot-password-sent').closest('[role="status"], [aria-live]')).toBeNull()
  })

  test('an invalid address is an error of its field', () => {
    show(<ForgotPasswordFlowForm />, { email: 'x', status: 'invalid' })
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('group', { name: 'Fix this to go on' }).textContent).toContain('Enter a valid email address.')
  })
})

describe('NewPasswordFlowForm', () => {
  test.each(['reset-password', 'invitation'] as const)('%s: a new password for managers, with the hint', (kind) => {
    show(<NewPasswordFlowForm kind={kind} token="t" />)
    const field = screen.getByLabelText(kind === 'invitation' ? 'Password' : 'New password')
    expect(field.getAttribute('autocomplete')).toBe('new-password')
    expect(field.getAttribute('aria-describedby')).toContain('hint')
    expect(screen.getByRole('button', { name: 'Show password' })).toBeTruthy()
  })

  test('says which account the link signs into, masked', () => {
    show(<NewPasswordFlowForm address="s•••@example.com" kind="invitation" token="t" />)
    expect(screen.getByTestId('link-for').textContent).toBe('This link is for s•••@example.com.')
  })

  test('says before the button whose session ends', () => {
    show(<NewPasswordFlowForm kind="reset-password" signedInAs="Amina" token="t" />)
    expect(screen.getByTestId('signed-in-here').textContent).toContain('signed in as Amina')
  })

  test('a failed save is a notice, a used link is the dead link', () => {
    const { unmount } = show(<NewPasswordFlowForm kind="reset-password" token="t" />, { status: 'failed' })
    expect(screen.getByTestId('new-password-error').textContent).toContain("That didn't work")
    unmount()
    show(<NewPasswordFlowForm kind="reset-password" token="t" />, { status: 'dead-link' })
    expect(document.activeElement).toBe(screen.getByTestId('dead-link'))
  })

  test('Bangla', () => {
    show(<NewPasswordFlowForm kind="invitation" token="t" />, { status: 'idle' }, 'bn')
    expect(screen.getByTestId('new-password-submit').textContent).toBe(bn.AccountLinks.inviteSubmit)
  })
})

describe('ConfirmAddressFlowForm and DeadLinkNotice', () => {
  test('confirming is one button', () => {
    show(<ConfirmAddressFlowForm token="t" />)
    expect(screen.getByTestId('confirm-address-submit').textContent).toBe('Confirm my email address')
  })

  test('a confirmation that finds its link dead moves the focus to the notice', () => {
    show(<ConfirmAddressFlowForm token="t" />, { status: 'dead-link' })
    expect(document.activeElement).toBe(screen.getByTestId('dead-link'))
  })

  test('a dead link that takes a form’s place is said once: it takes the focus and is no alert besides (#184)', () => {
    show(<DeadLinkNotice arrived kind="invitation" />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('group', { name: en.AccountLinks.deadTitle })).toBe(document.activeElement)
  })

  test('the focus that lands on it reads why the link failed and how to get another (#184)', () => {
    show(<DeadLinkNotice arrived kind="invitation" />)
    const { help, why } = deadLinkTexts.invitation
    const notice = screen.getByRole('group', { name: en.AccountLinks.deadTitle })
    expect(notice).toHaveAccessibleDescription(`${en.AccountLinks[why]} ${en.AccountLinks[help!]}`)
  })

  test('a link that was dead when the page opened takes no focus', () => {
    show(<DeadLinkNotice kind="invitation" />)
    expect(document.activeElement).toBe(document.body)
  })

  test('a dead link says where to go on', () => {
    show(<DeadLinkNotice kind="reset-password" />)
    expect(screen.getByRole('link', { name: 'Ask for a new link' }).getAttribute('href')).toBe('/forgot-password')
    expect(screen.getByRole('alert')).toBeTruthy()
  })
})
