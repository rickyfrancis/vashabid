import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen } from '@/test/render'
import { LanguageSwitcher } from './language-switcher'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  search: 'source=component-test',
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.search),
}))

vi.mock('./navigation', () => ({
  usePathname: () => '/words',
  useRouter: () => ({ replace: mocks.replace }),
}))

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    mocks.replace.mockReset()
    window.history.replaceState({}, '', '/en/words?source=component-test#entry')
  })

  test('renders a translated native selector with the current locale', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <LanguageSwitcher />
      </NextIntlClientProvider>,
    )

    const selector = screen.getByRole('combobox', {
      name: 'Interface language',
    })
    expect(selector).toHaveValue('en')
    expect(screen.getByRole('option', { name: 'বাংলা' })).toBeInTheDocument()
  })

  test('preserves the pathname, query, and fragment when changing locale', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <LanguageSwitcher />
      </NextIntlClientProvider>,
    )

    fireEvent.change(
      screen.getByRole('combobox', { name: 'Interface language' }),
      { target: { value: 'bn' } },
    )

    expect(mocks.replace).toHaveBeenCalledWith(
      '/words?source=component-test#entry',
      { locale: 'bn' },
    )
  })

  test.each([
    ['next=%2Fen%2Fwords%3Fq%3Dmann&a=b', 'next=%2Fbn%2Fwords%3Fq%3Dmann&a=b'],
    ['next=https%3A%2F%2Fevil.example', 'next=https%3A%2F%2Fevil.example'],
  ])('switches the address to return to as well: %s', (search, expected) => {
    mocks.search = search
    window.history.replaceState({}, '', `/en/login?${search}`)
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <LanguageSwitcher />
      </NextIntlClientProvider>,
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Interface language' }), { target: { value: 'bn' } })

    expect(mocks.replace).toHaveBeenCalledWith(`/words?${expected}`, { locale: 'bn' })
  })
})
