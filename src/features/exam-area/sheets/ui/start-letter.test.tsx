import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import type { SheetStartPage } from '../types'
import { AnswerSheetCard } from './practise-card'
import { StartScreen, type Repeat } from './start-screen'

const { startSheet } = vi.hoisted(() => ({ startSheet: vi.fn() }))
vi.mock('../actions', () => ({ discardSheet: vi.fn(), startSheet, townAt: vi.fn(), videoTitleOf: vi.fn(async () => null) }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh: vi.fn() }),
}))

const task = { points: ['Warum Sie schreiben', 'Seit wann', 'Was Sie vorschlagen', 'Wann Sie Zeit haben'], situation: 'Ihre Heizung ist kaputt.' }
const book = { address: 'Musterbuch', id: 6, name: 'Test 4', prepared: false, source: 'book' as const, videoId: null }
const empty: SheetStartPage = { details: { birthDate: '', centre: '', firstName: '', surname: '', town: '' }, open: [], tests: [] }

beforeEach(() => {
  vi.clearAllMocks()
  startSheet.mockResolvedValue({ kind: 'failed' })
})

async function show(page: SheetStartPage = empty, again?: Repeat) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
      <StartScreen again={again} page={page} />
    </NextIntlClientProvider>,
  )
  await act(async () => {})
}
const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const type = (label: string, value: string) => act(async () => void fireEvent.change(screen.getByLabelText(label), { target: { value } }))
const checkbox = (name: string) => screen.getByRole('checkbox', { name })
const start = () => tap(screen.getByRole('button', { name: 'Start' }))
const sent = () => startSheet.mock.calls.at(-1)![0]

async function fillTask(letter: 'A' | 'B') {
  await type(`Situation, task ${letter}`, task.situation)
  for (const [index, point] of task.points.entries()) await type(`Point ${index + 1}, task ${letter}`, point)
}

describe('starting an answer sheet with Schreiben and the exam clock (#260)', () => {
  test('asks for the letter task only where the letter is written on the sheet: A, and B if the test has it', async () => {
    await show()
    expect(screen.queryByLabelText('Situation, task A')).not.toBeInTheDocument()
    await tap(checkbox('Write the letter on the sheet'))
    await fillTask('A')
    expect(screen.queryByLabelText('Situation, task B')).not.toBeInTheDocument()
    await start()
    expect(sent()).toMatchObject({ letter: [task], parts: [] })
    await tap(screen.getByRole('button', { name: 'Add task B' }))
    await fillTask('B')
    await start()
    expect(sent().letter).toEqual([task, task])
    await tap(screen.getByRole('button', { name: 'Remove task B' }))
    await start()
    expect(sent().letter).toEqual([task])
    await tap(checkbox('Write the letter on the sheet'))
    await start()
    expect(sent()).not.toHaveProperty('letter')
  })

  test('offers the exam clock, off by default, where there is something it runs for', async () => {
    await show()
    const clock = () => screen.queryByRole('checkbox', { name: 'Exam clock' })
    expect(clock()).not.toBeInTheDocument()
    await tap(within(screen.getByRole('group', { name: 'Hören' })).getByRole('checkbox', { name: /Teil 1/ }))
    expect(clock()).not.toBeInTheDocument()
    await tap(within(screen.getByRole('group', { name: 'Lesen' })).getByRole('checkbox', { name: /Teil 1/ }))
    expect(clock()).not.toBeChecked()
    await start()
    expect(sent()).not.toHaveProperty('clock')
    await tap(clock()!)
    await start()
    expect(sent()).toMatchObject({ clock: true })
  })

  test('says what is missing of a task, and takes the learner to it', async () => {
    startSheet.mockResolvedValue({ errors: { letter: true }, kind: 'invalid' })
    await show()
    await tap(checkbox('Write the letter on the sheet'))
    await type('Situation, task A', task.situation)
    await start()
    expect(screen.getByRole('alert')).toHaveTextContent('Give each task its situation and all four points.')
    expect(screen.getByLabelText('Point 1, task A')).toHaveFocus()
    expect(screen.getByLabelText('Situation, task A')).not.toHaveAttribute('aria-invalid')
  })

  test('has the tasks again for a repeat, and says Schreiben where a sheet had it', async () => {
    await show({
      ...empty,
      open: [{ handedIn: false, id: 12, letter: true, parts: ['lesen-1'], test: book }],
      tests: [{ last: { day: '2026-06-03', letter: true, parts: [], right: 0, sheet: 10, total: 0 }, letterTasks: [task], test: { ...book, id: 7, name: 'Test 5' } }],
    })
    expect(screen.getByText('Lesen 1 · Schreiben')).toBeInTheDocument()
    expect(screen.getByText('Last time: Schreiben, on June 3, 2026')).toBeInTheDocument()
    await tap(screen.getByRole('button', { name: 'Do it again: Test 5' }))
    expect(checkbox('Write the letter on the sheet')).toBeChecked()
    expect(screen.getByLabelText('Point 4, task A')).toHaveValue('Wann Sie Zeit haben')
    await start()
    expect(sent()).toMatchObject({ letter: [task], test: 7 })
  })

  test('takes no typing in the task fields of a repeat before the page is ready, as it would be lost (#257)', async () => {
    const page = () => (
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
        <StartScreen again={{ letter: true, letterTasks: [task], parts: [], test: book }} page={empty} />
      </NextIntlClientProvider>
    )
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(page())
    expect(screen.getByLabelText('Situation, task A')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add task B' })).toBeDisabled()
    render(page(), { container, hydrate: true })
    await act(async () => {})
    expect(screen.getByLabelText('Situation, task A')).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Add task B' })).toBeEnabled()
  })

  test('has Schreiben among the open sheets on Practise', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
        <AnswerSheetCard open={[{ handedIn: false, id: 12, letter: true, parts: [], test: book }]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText('Schreiben')).toBeInTheDocument()
  })
})

describe('a prepared test and the printed empty sheet, with Schreiben (#260, #261)', () => {
  const link = 'https://www.youtube.com/watch?v=abcDEF12_-3'
  const prepared = { address: link, id: 20, name: 'Prepared 1', prepared: true, source: 'youtube' as const, videoId: 'abcDEF12_-3' }
  const page: SheetStartPage = { ...empty, prepared: [{ parts: ['lesen-1'], test: prepared }] }

  test('the one tap of a prepared test takes neither a letter nor the clock', async () => {
    await show(page)
    await tap(screen.getByRole('button', { name: 'Begin: Prepared 1' }))
    expect(sent()).not.toHaveProperty('letter')
    expect(sent()).not.toHaveProperty('clock')
  })

  test('taken from the form, it has the letter and the clock that were ticked there', async () => {
    await show(page)
    await type('Link or name of the book', link)
    await tap(within(screen.getByRole('group', { name: 'Lesen' })).getByRole('checkbox', { name: /Teil 2/ }))
    await tap(checkbox('Write the letter on the sheet'))
    await fillTask('A')
    await tap(checkbox('Exam clock'))
    await tap(screen.getByRole('button', { name: 'Take the prepared test' }))
    expect(sent()).toMatchObject({ clock: true, letter: [task], parts: ['lesen-2'], test: 20 })
  })

  const printed = () => document.querySelector('.as-print-only')
  const printEmpty = () => tap(screen.getByRole('button', { name: 'Print an empty sheet' }))

  test('the empty sheet has a page of empty lines where Schreiben is ticked, and none where it is not', async () => {
    vi.stubGlobal('print', vi.fn())
    await show()
    await printEmpty()
    expect(printed()!.querySelector('.as-written')).toBeNull()
    await tap(checkbox('Write the letter on the sheet'))
    const pages = [...printed()!.querySelectorAll('[data-page]')].map((each) => each.getAttribute('data-page'))
    // Schreiben alone where no Teil is ticked.
    expect(pages).toEqual(['schreiben'])
    expect(printed()!.querySelector('.as-written')).toHaveTextContent(/^$/)
    expect(printed()!.querySelectorAll('[data-page="schreiben"] [role="radio"][aria-checked="true"]')).toHaveLength(0)
    vi.unstubAllGlobals()
  })
})
