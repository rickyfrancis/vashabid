import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { gradeOf, type Verdict } from '../grade'
import type { LetterView, WritingView } from '../types'
import { WritingScreen } from '../writing-screen'
import type { PersonPointsView } from './points'

const { actions } = vi.hoisted(() => ({ actions: { enterPersonPoints: vi.fn(), readWriting: vi.fn() } }))
vi.mock('../requests', async (load) => ({ ...(await load<typeof import('../requests')>()), ...actions }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const judged = (level: string) => ({ level, quotes: ['weil ich bin krank'], reason: { english: 'Why.', german: 'Warum.' } })
const grade = gradeOf({ aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [], task: judged('B1-good'), vocabulary: judged('A2-good') } as Verdict)
const text = 'Sehr geehrte Frau Lorenz,\n\nich komme nicht, weil ich bin krank.'
const letter = (changes: Partial<LetterView> = {}): LetterView => ({
  failure: null, grade, handwriting: null, id: 3, personPoints: null, plan: { closing: '', greeting: '', points: ['', '', '', ''] }, practice: [], revision: 'r0',
  savedAt: Date.UTC(2027, 0, 10, 9), state: 'done', text, version: 1, ...changes,
})
const viewWith = (first: LetterView): WritingView => ({
  comparison: null, earlier: [], first, isRetired: false, mode: 'practice', model: null, second: null, secondsLeft: null,
  task: { id: 9, points: ['Grund', 'Dauer', 'Übung', 'Material'], situation: 'Schreiben Sie an Frau Lorenz.', topic: 'unterricht' },
  topics: [],
})
const rated: PersonPointsView = {
  ai: 14,
  criteria: [
    { ai: 5, criterion: 'task', difference: -1, note: 'Alle Punkte da', points: 4 },
    { ai: 4, criterion: 'communication', difference: 0, note: '', points: 4 },
    { ai: 2, criterion: 'correctness', difference: -1, note: '', points: 1 },
    { ai: 3, criterion: 'vocabulary', difference: 0, note: '', points: 3 },
  ],
  level: 'A2',
  points: 12,
  role: 'teacher',
}

async function show(first: LetterView, locale: 'bn' | 'en' = 'en') {
  actions.readWriting.mockResolvedValue(viewWith(first))
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <WritingScreen account={5} offer={{ kind: 'agreed', provider: 'anthropic' }} view={viewWith(first)} />
    </NextIntlClientProvider>,
  )
  await pass()
}
const pass = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))
const open = (name: string) => fireEvent.click(screen.getByText(name, { selector: 'summary' }))

HTMLElement.prototype.scrollIntoView = () => {}
const copied = vi.fn<(text: string) => Promise<void>>(async () => {})
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 10, 10) })
  copied.mockClear()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } })
  for (const action of Object.values(actions)) action.mockReset()
})
afterEach(() => void vi.useRealTimers())

describe('a letter for a person (#157)', () => {
  test('is given to a person as a page to print, with the grade only if the learner wants, and no name in its address (review 1)', async () => {
    await show(letter())
    open('Give it to a person')
    const page = screen.getByRole('link', { name: 'Open the page to print' })
    expect(page).toHaveAttribute('href', '/en/exams/dtz-b1/practise/writing/sheet/3')
    fireEvent.click(screen.getByRole('checkbox', { name: "Add the AI's grade" }))
    expect(page).toHaveAttribute('href', '/en/exams/dtz-b1/practise/writing/sheet/3?grade=yes')
    expect(screen.queryByRole('textbox', { name: /name/i })).toBeNull()
    expect(screen.getByText(/write a name in the box on the sheet/)).toBeVisible()
  })

  test('is copied as text, without the grade unless ticked', async () => {
    await show(letter())
    open('Give it to a person')
    fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }))
    await pass()
    const [copy] = copied.mock.calls[0]
    expect(copy).toContain('Schreiben Sie an Frau Lorenz.')
    expect(copy).toContain('ich komme nicht, weil ich bin krank.')
    expect(copy).toMatch(/Aufgabenbewältigung: __ \/ 5/)
    expect(copy).toMatch(/^Ein Brief zur Bewertung/)
    expect(copy).not.toMatch(/14 von 20/)
    expect(screen.getByText('Copied. Paste it into a message.')).toBeVisible()
  })

  test("takes a person's points: 0 to 5 per criterion, notes and the role, and no name", async () => {
    await show(letter())
    open("Enter a person's points")
    const form = screen.getByRole('button', { name: 'Save the points' }).closest('form')!
    expect(within(form).queryByRole('textbox', { name: /name/i })).toBeNull()
    const choose = (label: RegExp, value: string) => fireEvent.change(within(form).getByRole('combobox', { name: label }), { target: { value } })
    choose(/^Points for The task/, '4')
    choose(/^Points for Does it work as a letter/, '4')
    choose(/^Points for Grammar and spelling/, '1')
    choose(/^Points for Words/, '3')
    fireEvent.change(within(form).getByRole('textbox', { name: /Note on The task/ }), { target: { value: 'Alle Punkte da' } })
    fireEvent.click(within(form).getByRole('radio', { name: 'Teacher' }))
    actions.enterPersonPoints.mockResolvedValue({ kind: 'saved', view: viewWith(letter({ personPoints: rated })) })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the points' }))
    await pass()
    expect(actions.enterPersonPoints).toHaveBeenCalledWith(5, 9, 3, {
      notes: { communication: '', correctness: '', task: 'Alle Punkte da', vocabulary: '' },
      points: { communication: 4, correctness: 1, task: 4, vocabulary: 3 },
      role: 'teacher',
    })
    expect(screen.getByRole('region', { name: "A person's points" })).toBeVisible()
  })

  test("shows a person's points beside the AI grade with the difference per criterion", async () => {
    await show(letter({ personPoints: rated }))
    const points = screen.getByRole('region', { name: "A person's points" })
    expect(points).toHaveTextContent('12 of 20 points')
    expect(points).toHaveTextContent('Rated by: Teacher')
    const rows = within(points).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
    expect(rows).toEqual([['4', '5', '-1'], ['4', '4', '0'], ['1', '2', '-1'], ['3', '3', '0']])
    expect(points).toHaveTextContent(/These points count for this letter. The AI's grade stays a practice estimate./)
  })

  test('in Bangla', async () => {
    await show(letter({ personPoints: rated }), 'bn')
    expect(screen.getByRole('region', { name: 'একজন ব্যক্তির দেওয়া পয়েন্ট' })).toHaveTextContent('মূল্যায়ন করেছেন: শিক্ষক')
    expect(screen.getByText('একজন ব্যক্তিকে দিন', { selector: 'summary' })).toBeVisible()
  })

  test("reads the rater's note in no particular language (review 1)", async () => {
    await show(letter({ personPoints: rated }))
    expect(screen.getByText('Alle Punkte da')).not.toHaveAttribute('lang')
  })

  test("shows a person's points on an earlier round, where they count (review 1)", async () => {
    const earlier = letter({ id: 2, personPoints: rated })
    actions.readWriting.mockResolvedValue({ ...viewWith(letter({ grade: null, state: 'draft', text: '' })), earlier: [earlier] })
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <WritingScreen account={5} offer={{ kind: 'agreed', provider: 'anthropic' }} view={{ ...viewWith(letter({ grade: null, id: 4, state: 'draft', text: '' })), earlier: [earlier] }} />
      </NextIntlClientProvider>,
    )
    await pass()
    const round = screen.getByText(/12 of 20 points from a person/, { selector: 'summary' })
    fireEvent.click(round)
    expect(within(round.closest('details')!).getByRole('region', { name: "A person's points" })).toHaveTextContent('Rated by: Teacher')
  })

  test("puts a person's points in a box a keyboard can scroll, named by their heading (#242)", async () => {
    await show(letter({ personPoints: rated }))

    const { criterion, title } = enMessages.ExamWriting.forPerson.points
    const box = screen.getByRole('region', { name: `${title} ${criterion}` })
    expect(box).toHaveAttribute('tabindex', '0')
    expect(within(box).getByRole('table')).toBeInTheDocument()
  })
})
