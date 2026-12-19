import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { NewPasswordForm } from './new-password-form'

vi.mock('./actions', () => ({ acceptInvitation: vi.fn(), setNewPassword: vi.fn() }))

function show(props: Partial<React.ComponentProps<typeof NewPasswordForm>>, locale: 'bn' | 'en' = 'en') {
  render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <NewPasswordForm kind="invitation" token="the-token" {...props} />
    </NextIntlClientProvider>,
  )
}

test.each([
  ['invitation', 'en', /signed in as Amina\. Saving this password signs Amina out here/],
  ['reset-password', 'en', /signed in as Amina\. Saving this password signs Amina out here/],
  ['invitation', 'bn', /Amina নামে সাইন ইন করা আছে/],
] as const)('says before the button whose session ends (%s, %s)', (kind, locale, text) => {
  show({ kind, signedInAs: 'Amina' }, locale)

  const note = screen.getByText(text)
  expect(note.compareDocumentPosition(screen.getByRole('button')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test.each([
  ['en', /signs Amina out here and signs you in with the new password instead\.$/],
  ['bn', /নতুন পাসওয়ার্ড দিয়ে আপনি সাইন ইন হবেন/],
] as const)('says that the new password signs in, not that a sign-in form comes next (%s, #170)', (locale, text) => {
  show({ kind: 'invitation', signedInAs: 'Amina' }, locale)

  expect(screen.getByTestId('signed-in-here').textContent).toMatch(text)
  expect(screen.getByTestId('signed-in-here').textContent).not.toMatch(/sign-in form comes next|তারপর সাইন ইন করতে হবে/)
})

test('says nothing of it when nobody is signed in', () => {
  show({})

  expect(screen.queryByTestId('signed-in-here')).toBeNull()
})
