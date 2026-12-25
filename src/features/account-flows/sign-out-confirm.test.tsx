import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { act, fireEvent, render, screen } from '@/test/render'
import { memoryStore, Outbox } from '@/features/installable-app/outbox/outbox'
import { OutboxContext } from '@/features/installable-app/outbox-context'

vi.mock('@/features/auth/actions', () => ({ endSession: vi.fn(), logout: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}))

import { SignOutConfirm } from './sign-out-confirm'

function show(locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <SignOutConfirm account={5} />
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

test('staying leads back to the start page (#213)', () => {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SignOutConfirm account={5} home="/exams/dtz-b1" />
    </NextIntlClientProvider>,
  )

  expect(screen.getByRole('link', { name: 'Stay signed in' }).getAttribute('href')).toBe('/exams/dtz-b1')
})

test('Bangla', () => {
  show('bn')
  expect(screen.getByRole('button', { name: 'সাইন আউট' })).toBeTruthy()
})

test('warns before it signs out with a recording that waits (#169)', async () => {
  const outbox = new Outbox(memoryStore(), {})
  await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: 't' })
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <OutboxContext.Provider value={{ account: 'a1', outbox }}>
        <SignOutConfirm account={5} />
      </OutboxContext.Provider>
    </NextIntlClientProvider>,
  )
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Sign out' })))

  expect(screen.getByRole('alert').textContent).toContain('1 recording has not been sent yet')
  expect(screen.getByRole('button', { name: 'Sign out anyway' })).toBeTruthy()
})
