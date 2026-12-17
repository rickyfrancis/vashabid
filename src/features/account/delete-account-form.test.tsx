import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import type { DeleteAccountFormState } from './types'

const { actionState } = vi.hoisted(() => ({ actionState: { current: { status: 'idle' } as DeleteAccountFormState } }))

vi.mock('./actions', () => ({ deleteAccount: vi.fn() }))
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  useActionState: () => [actionState.current, vi.fn(), false],
}))

import { DeleteAccountForm } from './delete-account-form'

function renderForm(locale: 'bn' | 'en', state: DeleteAccountFormState) {
  actionState.current = state
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <DeleteAccountForm />
    </NextIntlClientProvider>,
  )
}

test('says nothing went wrong before it is sent', () => {
  renderForm('en', { status: 'idle' })

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByLabelText('Your password')).toBeRequired()
  expect(screen.getByRole('checkbox')).toBeRequired()
})

test.each([
  ['wrong-password', 'That is not your password. Nothing was deleted.', 'এটি আপনার পাসওয়ার্ড নয়। কিছুই মোছা হয়নি।'],
  ['locked', /Try again in 10 minutes/, /১০ মিনিট পরে আবার চেষ্টা করুন/],
  ['rate-limited', /a lot of attempts in a short time/, /অল্প সময়ে অনেকবার চেষ্টা করা হয়েছে/],
  ['last-admin', /last active admin/, /শেষ সক্রিয় অ্যাডমিন/],
  ['unconfirmed', /Tick the box/, /বাক্সে টিক দিন/],
  ['failed', /Nothing was changed/, /কিছুই বদলায়নি/],
] as const)('says why the account is still there: %s', (status, english, bangla) => {
  const { unmount } = renderForm('en', { status })
  expect(screen.getByRole('alert')).toHaveTextContent(english)
  unmount()

  renderForm('bn', { status })
  expect(screen.getByRole('alert')).toHaveTextContent(bangla)
})
