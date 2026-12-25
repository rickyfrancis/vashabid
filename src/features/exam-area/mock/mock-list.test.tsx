import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { MockList } from './mock-list'
import type { MockFormListing } from './types'

vi.mock('./actions', () => ({ beginMock: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exams/dtz-b1/mock',
}))

const forms: MockFormListing[] = [
  { done: 1, number: 1, status: 'available', title: 'Übungssatz 1' },
  { done: 0, number: 2, status: 'no-audio', title: 'Übungssatz 2' },
  { done: 0, number: 3, status: 'incomplete', title: 'Übungssatz 3' },
]
const show = (open: null | number, locale: 'bn' | 'en' = 'en', openForm: null | number = null) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <MockList forms={[...forms, { done: 0, number: 4, status: 'available', title: 'Übungssatz 4' }]} open={open} openForm={openForm} />
    </NextIntlClientProvider>,
  )

describe('the list of mock exams (#151)', () => {
  test('each form says whether it can be taken, and a begin asks first, as the clock does not stop', () => {
    show(null)
    const first = screen.getByRole('region', { name: 'Übungssatz 1' })
    expect(first).toHaveTextContent('You took this practice exam once.')
    expect(within(first).getByRole('link', { name: 'Answer key' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Übungssatz 2' })).toHaveTextContent('A recording of this practice exam is missing')
    expect(screen.getByRole('region', { name: 'Übungssatz 3' })).toHaveTextContent('This practice exam is not complete yet')
    expect(within(screen.getByRole('region', { name: 'Übungssatz 2' })).queryByRole('button')).toBeNull()

    fireEvent.click(within(first).getByRole('button', { name: 'Begin practice exam 1' }))
    expect(first).toHaveTextContent('The clock begins at once and runs for 100 minutes')
    expect(within(first).getByRole('button', { name: 'Yes, begin' })).toHaveAttribute('type', 'submit')
  })

  test('while a mock is open: the way on with it; no begin, no answer key, no marks, and not the questions of its form', () => {
    show(8, 'en', 1)
    expect(screen.getByRole('link', { name: 'Go on with the mock exam' })).toHaveAttribute('href', '/exams/dtz-b1/mock/8')
    expect(screen.getByText('While it is open, answer keys, typing in marks and the questions of this practice exam wait until it closes.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Begin/ })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Answer key' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Enter the marks of a printed answer sheet' })).toBeNull()
    const own = screen.getByRole('region', { name: 'Übungssatz 1' })
    expect(within(own).queryByRole('link', { name: 'Questions to print' })).toBeNull()
    expect(within(own).getByRole('link', { name: 'Answer sheet to print' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Übungssatz 4' })).getByRole('link', { name: 'Questions to print' })).toBeInTheDocument()
  })

  test('in Bangla', () => {
    show(null, 'bn')
    expect(screen.getByRole('heading', { level: 1, name: 'মক পরীক্ষা' })).toBeInTheDocument()
    expect(screen.getAllByText(/Hören/).length).toBeGreaterThan(0)
  })
})
