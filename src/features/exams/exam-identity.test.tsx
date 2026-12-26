import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { ExamIdentity } from './exam-identity'
import type { ExamKey } from './registry'

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: pathname,
}))

function show(at: string, granted: ExamKey[], locale: 'bn' | 'en' = 'en') {
  pathname.mockReturnValue(at)
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages}>
      <ExamIdentity granted={granted} />
      <button type="button">elsewhere</button>
    </NextIntlClientProvider>,
  )
}
const button = () => screen.getByRole('button', { name: 'Switch exam' })
const links = () => screen.queryAllByRole('link').map((link) => [link.textContent?.trim(), link.getAttribute('href')]).filter(([, href]) => href !== '/')

beforeEach(() => vi.clearAllMocks())

describe('what says which exam one is in (#216)', () => {
  test.each([
    ['/exams/dtz-b1/words', 'DTZ B1'],
    ['/exams/lid/cards', 'Leben in Deutschland'],
    // A page of the site in the exam's frame.
    ['/review', 'DTZ B1'],
  ])('the exam’s name, in German, on %s', (at, name) => {
    show(at, ['dtz-b1', 'lid'])
    expect(screen.getByText(name)).toHaveAttribute('lang', 'de')
  })

  test('the rest of the site is one link away', () => {
    show('/exams/lid', ['dtz-b1', 'lid'], 'bn')
    expect(screen.getByRole('link', { name: 'পুরো ভাষাবিদ' })).toHaveAttribute('href', '/')
  })

  test('a button opens the other exams and the hub, and says whether it is open', () => {
    show('/exams/lid', ['dtz-b1', 'lid'])
    expect(button()).toHaveAttribute('aria-expanded', 'false')
    expect(links()).toEqual([])

    fireEvent.click(button())

    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(links()).toEqual([['DTZ B1', '/exams/dtz-b1'], ['All exams', '/exams']])
    expect(screen.getByRole('link', { name: 'DTZ B1' }).querySelector('[lang="de"]')).not.toBeNull()
    expect(document.getElementById(button().getAttribute('aria-controls')!)).toContainElement(screen.getByRole('link', { name: 'All exams' }))
  })

  test('Escape closes it and puts the keyboard back on the button', () => {
    show('/exams/lid', ['dtz-b1', 'lid'])
    fireEvent.click(button())
    screen.getByRole('link', { name: 'All exams' }).focus()

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

    expect(button()).toHaveAttribute('aria-expanded', 'false')
    expect(button()).toHaveFocus()
  })

  test('it closes when the keyboard leaves it, and when a link of it is followed', () => {
    show('/exams/lid', ['dtz-b1', 'lid'])
    fireEvent.click(button())
    fireEvent.blur(button(), { relatedTarget: screen.getByRole('button', { name: 'elsewhere' }) })
    expect(button()).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(button())
    fireEvent.click(screen.getByRole('link', { name: 'All exams' }))
    expect(button()).toHaveAttribute('aria-expanded', 'false')
  })

  /** Safari gives a link that is pressed no focus: the button blurs to nothing before the click lands. */
  test('stays open while the focus goes nowhere, as on a press of a link in Safari, and closes on a press outside', () => {
    show('/exams/lid', ['dtz-b1', 'lid'])
    fireEvent.click(button())
    fireEvent.blur(button(), { relatedTarget: null })
    expect(button()).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'elsewhere' }))
    expect(button()).toHaveAttribute('aria-expanded', 'false')
  })

  /** The list is in the page: closing it moves what is below, so not before the press has found its target. */
  test('a press outside closes it only with its click: not at the press, nor at the blur the press brings', () => {
    show('/exams/lid', ['dtz-b1', 'lid'])
    fireEvent.click(button())
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' })

    fireEvent.pointerDown(elsewhere)
    fireEvent.blur(button(), { relatedTarget: elsewhere })
    // A scroll by touch ends here, with no click.
    fireEvent.pointerCancel(elsewhere)
    expect(button()).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(elsewhere)
    expect(button()).toHaveAttribute('aria-expanded', 'false')
  })

  test('after a press the keyboard still closes it by leaving', () => {
    show('/exams/lid', ['dtz-b1', 'lid'])
    fireEvent.click(button())
    fireEvent.pointerDown(button())
    fireEvent.keyDown(button(), { key: 'Tab' })
    fireEvent.blur(button(), { relatedTarget: screen.getByRole('button', { name: 'elsewhere' }) })
    expect(button()).toHaveAttribute('aria-expanded', 'false')
  })

  test('an account with one exam has nothing to switch to', () => {
    show('/exams/lid', ['lid'])
    expect(screen.getByText('Leben in Deutschland')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Switch exam' })).toBeNull()
  })
})
