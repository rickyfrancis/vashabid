import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { LidOverviewContent } from './overview-page-content'
import type { LidOverview } from './service'

vi.mock('@/features/exams/start-page-actions', () => ({ saveStartPage: vi.fn() }))
vi.mock('@/features/design/actions', () => ({ saveDesignChoice: vi.fn() }))
const { saveLidSettings } = vi.hoisted(() => ({ saveLidSettings: vi.fn() }))
vi.mock('./actions', () => ({ beginLidTest: vi.fn(), saveLidSettings }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const overview: LidOverview = {
  known: 2,
  openTest: null,
  questions: 8,
  settings: { date: null, state: null },
  tests: [{ finishedAt: '2026-12-18T10:00:00.000Z', id: 4, score: { naturalisation: false, passed: true, right: 5, total: 9 } }],
  topics: { gesellschaft: 5, staat: 2 },
}

const { query } = vi.hoisted(() => ({ query: { current: '' } }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query.current) }))

const startPage = { chosen: 'home' as const, granted: ['dtz-b1' as const, 'lid' as const] }
const preferences = { mode: 'system', textSize: 'normal', theme: 'coded' } as const

const show = (shown: LidOverview, takesDtz = true, newLook = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <LidOverviewContent locale="en" overview={shown} sheet={newLook ? { preferences } : null} startPage={startPage} takesDtz={takesDtz} />
    </NextIntlClientProvider>,
  )

describe('the tab "Leben in Deutschland" (#152)', () => {
  test('readiness, the last tests with both lines, and a quiz for each topic with questions', () => {
    show(overview)
    expect(screen.getByText('You know 2 of 8 questions.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /5 of 9 right/ })).toHaveAttribute('href', '/exams/lid/test/4')
    expect(screen.getByRole('link', { name: 'Mensch und Gesellschaft' })).toHaveAttribute('href', '/exams/lid/quiz/gesellschaft')
    expect(screen.queryByRole('link', { name: 'Das Bundesland' })).toBeNull()
  })

  test.each([true, false])('says what the date does to the day’s plan only to an account with the DTZ (#213): %s', (takesDtz) => {
    show(overview, takesDtz)

    expect(screen.queryByText(/your German test/) !== null).toBe(takesDtz)
  })

  test.each(['from=today', 'from=exam'])('opened from Today (%s), leads back there and keeps the way on its pages (#216)', (from) => {
    query.current = from
    show(overview)
    query.current = ''

    expect(screen.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/exams/dtz-b1')
    expect(screen.getByRole('link', { name: /Question cards/ })).toHaveAttribute('href', `/exams/lid/cards?${from}`)
    expect(screen.getByRole('link', { name: 'Mensch und Gesellschaft' })).toHaveAttribute('href', `/exams/lid/quiz/gesellschaft?${from}`)
    expect(screen.getByRole('link', { name: /5 of 9 right/ })).toHaveAttribute('href', `/exams/lid/test/4?${from}`)
  })

  test.each([['', true], ['from=elsewhere', true], ['from=today', false]])('has no way back to Today with "%s" (DTZ: %s) (#216)', (from, takesDtz) => {
    query.current = from
    show(overview, takesDtz)
    query.current = ''

    expect(screen.queryByRole('link', { name: 'Back to Today' })).toBeNull()
  })

  test('has the places the tabs "Quiz" and "Test" lead to (#216)', () => {
    show(overview)
    expect(document.getElementById('quiz')).toHaveTextContent('Quizzes by topic')
    expect(document.getElementById('test')).toHaveTextContent('Test as the real one')
  })

  test('on the older page the date, the state and the start page stand below (#216)', () => {
    show(overview)

    expect(screen.getByLabelText('Your federal state')).toBeInTheDocument()
    expect(screen.getByLabelText(/Date of your test/)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Start page' })).toBeInTheDocument()
  })

  test.each([
    ['the button at the top', 'Settings'],
    ['the link where the form stood', 'Test date and federal state'],
  ])('in the new design they are in the settings sheet of this exam, opened by %s (#216)', (_how, name) => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
    show(overview, true, true)
    // The form is nowhere on the page itself: only in the sheet, which is closed.
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Your federal state' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name }))

    const sheet = within(screen.getByRole('dialog', { name: 'Settings' }))
    expect(sheet.getByLabelText('Your federal state')).toBeInTheDocument()
    expect(sheet.getByLabelText(/Date of your test/)).toBeInTheDocument()
    expect(sheet.getByRole('group', { name: 'Start page' })).toBeInTheDocument()
    expect(sheet.getByRole('link', { name: 'Account and settings' })).toHaveAttribute('href', '/settings')
    // Nothing of the DTZ's settings.
    expect(sheet.queryByText('Minutes a day')).toBeNull()
  })

  test.each(['quiz', 'test'])('a link to the place "%s" on the page puts the keyboard there, also when followed again (#216)', async (id) => {
    show(overview)
    const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: `${location.pathname}#${id}`, textContent: 'tab' }))
    link.addEventListener('click', (event) => event.preventDefault())
    const target = document.getElementById(id)!
    expect(target).toHaveAttribute('tabindex', '-1')

    fireEvent.click(link)
    await waitFor(() => expect(target).toHaveFocus())
    target.blur()
    fireEvent.click(link)
    await waitFor(() => expect(target).toHaveFocus())
    link.remove()
  })

  test.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])('a press that opens the link elsewhere (%o) leaves the keyboard where it is (#216)', async (press) => {
    show(overview)
    const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: `${location.pathname}#test`, textContent: 'tab' }))
    link.addEventListener('click', (event) => event.preventDefault())

    fireEvent.click(link, press)
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(document.getElementById('test')).not.toHaveFocus()
    link.remove()
  })

  test('opened at a place on the page, the keyboard starts there (#216)', async () => {
    location.hash = '#test'
    show(overview)
    await waitFor(() => expect(document.getElementById('test')).toHaveFocus())
    location.hash = ''
  })

  test('without questions, the places the tabs lead to are there and say so (#216)', () => {
    show({ ...overview, questions: 0, tests: [], topics: {} })

    expect(document.getElementById('quiz')).toHaveTextContent('There are no questions yet.')
    expect(document.getElementById('test')).toHaveTextContent('There are no questions for a test yet.')
    expect(screen.queryByRole('button', { name: 'Begin a test' })).toBeNull()
  })

  test.each([['older page', false], ['settings sheet', true]])('a refused date keeps what was sent, on the %s (#216)', async (_where, newLook) => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
    saveLidSettings.mockResolvedValueOnce({ status: 'invalid', values: { date: '20260-03-05', state: 'bayern' } })
    show({ ...overview, settings: { date: '2027-01-01', state: 'berlin' } }, true, newLook)
    if (newLook) fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const date = screen.getByLabelText<HTMLInputElement>(/Date of your test/)

    await act(async () => {
      fireEvent.submit(date.closest('form')!)
    })

    expect(await screen.findByText('Please enter a valid date.')).toBeInTheDocument()
    expect(screen.getByLabelText<HTMLInputElement>(/Date of your test/).value).toBe('20260-03-05')
    expect(screen.getByLabelText<HTMLSelectElement>('Your federal state').value).toBe('bayern')
  })

  test.each([
    ['on the older page', false, 'Choose your federal state below to practise its questions.'],
    ['in the new design', true, 'Choose your federal state in the settings to practise its questions.'],
  ])('says where the state is chosen %s (#216)', (_where, newLook, text) => {
    show(overview, true, newLook)
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  test('a running test goes on without a state; a new one is offered otherwise (fix 4)', () => {
    show({ ...overview, openTest: 7 })
    expect(screen.getByRole('button', { name: 'Go on with your test' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Begin a test' })).toBeNull()
  })
})
