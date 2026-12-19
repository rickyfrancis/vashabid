import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { fireEvent, render, screen } from '@/test/render'

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }))
vi.mock('@/features/auth/actions', () => ({ logout }))

import { SignOutConfirm } from './sign-out-confirm'

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})

function show(locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <SignOutConfirm />
    </NextIntlClientProvider>,
  )
}

test('asks before it signs out, and staying changes nothing', () => {
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  const dialog = screen.getByRole('dialog', { name: 'Sign out of Vashabid?' })
  expect(dialog).toHaveAttribute('open')
  fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }))
  expect(dialog).not.toHaveAttribute('open')
  expect(logout).not.toHaveBeenCalled()
})

test('confirming posts the sign-out with the locale', () => {
  const { container } = show()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  const form = container.querySelector('dialog form') as HTMLFormElement
  expect(form.querySelector('input[name="locale"]')?.getAttribute('value')).toBe('en')
  expect(form.querySelector('button[type="submit"]')?.textContent).toBe('Sign out')
})

test('Bangla', () => {
  show('bn')
  expect(screen.getByRole('button', { name: 'সাইন আউট' })).toBeTruthy()
})
