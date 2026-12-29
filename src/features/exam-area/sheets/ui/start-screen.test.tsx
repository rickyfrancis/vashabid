import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import type { SheetStartPage } from '../types'
import { StartScreen, type Repeat } from './start-screen'

const { discardSheet, refresh, startSheet } = vi.hoisted(() => ({ discardSheet: vi.fn(), refresh: vi.fn(), startSheet: vi.fn() }))
vi.mock('../actions', () => ({ discardSheet, startSheet }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))

const youtube = { address: 'https://www.youtube.com/watch?v=abcDEF12_-3', id: 5, name: 'Modelltest 3', prepared: false, source: 'youtube' as const, videoId: 'abcDEF12_-3' }
const book = { address: 'Musterbuch', id: 6, name: 'Test 4', prepared: false, source: 'book' as const, videoId: null }
const empty: SheetStartPage = { details: { birthDate: '', centre: '', firstName: '', surname: '', town: '' }, open: [], tests: [] }
const full: SheetStartPage = {
  details: { birthDate: '1992-06-28', centre: 'Musterprüfstelle', firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' },
  open: [{ handedIn: false, id: 12, parts: ['lesen-1'], test: book }, { handedIn: true, id: 11, parts: ['hoeren-1'], test: youtube }],
  tests: [{ last: { day: '2026-06-03', parts: ['hoeren-1', 'hoeren-2'], right: 7, sheet: 10, total: 9 }, test: youtube }],
}

beforeEach(() => {
  vi.clearAllMocks()
  startSheet.mockResolvedValue({ kind: 'failed' })
  discardSheet.mockResolvedValue(true)
})

async function show(page: SheetStartPage, again?: Repeat) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
      <StartScreen again={again} page={page} />
    </NextIntlClientProvider>,
  )
  await act(async () => {})
}

const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const type = (label: string, value: string) => act(async () => void fireEvent.change(screen.getByLabelText(label), { target: { value } }))
const parts = (area: string) => screen.getByRole('group', { name: area })

describe('beginning an answer sheet (#256)', () => {
  test('takes a link or book, the test’s name, the parts and the head', async () => {
    await show(empty)
    await type('Link or name of the book', 'https://youtu.be/abcDEF12_-3')
    await type('Name of the test', 'Modelltest 3')
    await tap(within(parts('Hören')).getByRole('checkbox', { name: 'All of Hören' }))
    await tap(within(parts('Lesen')).getByRole('checkbox', { name: /^Teil 2/ }))
    await type('Name', 'Mustermann')
    await type('Town', 'Musterstadt')
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith(
      { birthDate: '', centre: '', entry: 'https://youtu.be/abcDEF12_-3', firstName: '', name: 'Modelltest 3', parts: ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-2'], surname: 'Mustermann', town: 'Musterstadt' },
      'en',
    )
  })

  test('says what is wrong, field by field', async () => {
    startSheet.mockResolvedValue({ errors: { entry: true, name: true, parts: true }, kind: 'invalid' })
    await show(empty)
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByLabelText('Link or name of the book')).toHaveAccessibleDescription(/Enter a web link or the name of a book/)
    expect(screen.getByLabelText('Link or name of the book')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Enter the name of the test, 120 characters at most.')).toBeInTheDocument()
    expect(screen.getByText('Choose at least one part.')).toBeInTheDocument()
  })

  test('repeats a test done before with its parts, without typing it again', async () => {
    await show(full)
    await tap(screen.getByRole('button', { name: 'Do it again: Modelltest 3' }))
    expect(screen.queryByLabelText('Link or name of the book')).not.toBeInTheDocument()
    expect(within(parts('Hören')).getByRole('checkbox', { name: /^Teil 1/ })).toBeChecked()
    expect(within(parts('Hören')).getByRole('checkbox', { name: /^Teil 3/ })).not.toBeChecked()
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith({ ...full.details, parts: ['hoeren-1', 'hoeren-2'], test: 5 }, 'en')
    await tap(screen.getByRole('button', { name: 'Choose another test' }))
    expect(screen.getByLabelText('Link or name of the book')).toBeInTheDocument()
  })

  test('opens with the test of a finished sheet chosen, when its result asked to do it again', async () => {
    await show(full, { parts: ['hoeren-1'], test: youtube })
    expect(screen.getByRole('heading', { name: 'Do “Modelltest 3” again' })).toBeInTheDocument()
  })

  test('lists the last result of each test, and leads to it', async () => {
    await show(full)
    expect(screen.getByText('Last time: 7 of 9 right, on June 3, 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the result: Modelltest 3' })).toHaveAttribute('href', '/exams/dtz-b1/practise/sheets/10')
  })

  test('offers the open sheets to go on with, and throws one away only after a question', async () => {
    await show(full)
    expect(screen.getByRole('link', { name: 'Go on: Test 4' })).toHaveAttribute('href', '/exams/dtz-b1/practise/sheets/12')
    expect(screen.getByRole('link', { name: 'Check it: Modelltest 3' })).toHaveAttribute('href', '/exams/dtz-b1/practise/sheets/11')
    await tap(screen.getByRole('button', { name: 'Throw away: Test 4' }))
    expect(discardSheet).not.toHaveBeenCalled()
    expect(screen.getByText('Throw this sheet away? Its answers are lost.')).toHaveFocus()
    await tap(screen.getByRole('button', { name: 'No, keep it' }))
    expect(screen.getByRole('button', { name: 'Throw away: Test 4' })).toHaveFocus()
    await tap(screen.getByRole('button', { name: 'Throw away: Test 4' }))
    await tap(screen.getByRole('button', { name: 'Yes, throw it away' }))
    expect(discardSheet).toHaveBeenCalledWith(12)
    expect(refresh).toHaveBeenCalled()
  })
})
