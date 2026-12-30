import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { StoredPaper } from '../attempts-repository'
import type { ItemTaskOverview } from '../item-tasks/service'
import type { MockListed } from '../mock/types'
import type { SpeakingResults } from '../speaking/practice/progress'
import type { ListedWritingTask } from '../writing/types'
import { paperResult } from './paper'
import { pointsOverTime } from './points-over-time'
import { ResultsPageContent } from './results-page-content'

const { actions } = vi.hoisted(() => ({ actions: { deletePaper: vi.fn(), savePaper: vi.fn() } }))
vi.mock('./actions', () => actions)

const whole: StoredPaper = { day: '2026-06-01', id: 5, name: 'Satz 1', points: { 'hoeren-lesen': 30, schreiben: 6, sprechen: 74.5 } }
const partly: StoredPaper = { day: '2026-05-01', id: 4, name: null, points: { 'hoeren-lesen': 33, schreiben: null, sprechen: null } }

const nothingSpoken: SpeakingResults = {
  'sprechen-1': { answers: 0, isEnough: false, latest: null, speed: [] },
  'sprechen-2': { answers: 0, isEnough: false, latest: null, speed: [] },
  'sprechen-3': { answers: 0, isEnough: false, latest: null, speed: [] },
}
const show = (
  papers: StoredPaper[],
  locale: 'bn' | 'en' = 'en',
  reading: ItemTaskOverview['firstTry'] = {},
  listening: ItemTaskOverview['firstTry'] = {},
  speaking: SpeakingResults = nothingSpoken,
  letters: ListedWritingTask[] = [],
) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <ResultsPageContent letters={letters} listening={listening} papers={papers} reading={reading} speaking={speaking} today="2026-06-10" />
    </NextIntlClientProvider>,
  )
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element))

beforeEach(() => {
  actions.savePaper.mockReset().mockResolvedValue({ status: 'saved' })
  actions.deletePaper.mockReset().mockResolvedValue(true)
})

describe('the page Results (#136)', () => {
  test('shows the level per area, the overall result, and what is missing', () => {
    show([whole])
    const card = screen.getByRole('article', { name: 'Satz 1' })
    expect(within(card).getByText('Overall result: A2')).toBeVisible()
    const rows = within(card).getAllByRole('row').map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
    expect(rows).toEqual([
      ['30 of 45', 'A2', '3 points to B1'],
      ['6 of 20', 'below A2', '1 point to A2'],
      ['74.5 of 100', 'A2', '0.5 points to B1'],
    ])
    expect(within(card).getAllByRole('rowheader').map((header) => header.textContent)).toEqual(['Listening and readingHören + Lesen', 'WritingSchreiben', 'SpeakingSprechen'])
    const way = within(card).getByRole('list', { name: 'The shortest way to B1 overall:' })
    expect(within(way).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Listening and reading: 3 points more, for B1',
      'Writing: 1 point more, for A2',
      'Speaking: 0.5 points more, for B1',
    ])
  })

  test.each([
    ['en', 'Reading: right at first try', ['Lesen Teil 1not enough yet', 'Lesen Teil 28 of 11 right', 'Lesen Teil 3not enough yet', 'Lesen Teil 4not enough yet', 'Lesen Teil 5not enough yet']],
    ['bn', 'পড়া: প্রথম চেষ্টায় সঠিক', ['Lesen Teil 1এখনো যথেষ্ট নয়', 'Lesen Teil 2১১টির মধ্যে ৮টি সঠিক', 'Lesen Teil 3এখনো যথেষ্ট নয়', 'Lesen Teil 4এখনো যথেষ্ট নয়', 'Lesen Teil 5এখনো যথেষ্ট নয়']],
  ] as const)('says for each part of reading how much was right at first try, and where there is too little to say (#139, %s)', (locale, name, rows) => {
    show([], locale, { 'lesen-1': { isEnough: false, right: 4, total: 5 }, 'lesen-2': { isEnough: true, right: 8, total: 11 } })
    expect(within(screen.getByRole('table', { name })).getAllByRole('row').map((row) => row.textContent)).toEqual(rows)
  })

  test.each([
    ['en', 'Listening: right at first try', ['Hören Teil 1not enough yet', 'Hören Teil 210 of 12 right', 'Hören Teil 3not enough yet', 'Hören Teil 4not enough yet']],
    ['bn', 'শোনা: প্রথম চেষ্টায় সঠিক', ['Hören Teil 1এখনো যথেষ্ট নয়', 'Hören Teil 2১২টির মধ্যে ১০টি সঠিক', 'Hören Teil 3এখনো যথেষ্ট নয়', 'Hören Teil 4এখনো যথেষ্ট নয়']],
  ] as const)('and for each part of listening (#146, %s)', (locale, name, rows) => {
    show([], locale, {}, { 'hoeren-1': { isEnough: false, right: 2, total: 3 }, 'hoeren-2': { isEnough: true, right: 10, total: 12 } })
    expect(within(screen.getByRole('table', { name })).getAllByRole('row').map((row) => row.textContent)).toEqual(rows)
  })

  test('a part that was not done gives no overall result', () => {
    show([partly])
    const card = screen.getByRole('article', { name: 'Practice exam' })
    expect(within(card).getByText('No overall result, because a part is missing.')).toBeVisible()
    expect(within(card).getAllByText('not done')).toHaveLength(2)
    expect(within(card).queryByText(/^Overall result/)).toBeNull()
  })

  test('without any points it says so, and offers to enter some for today', () => {
    show([])
    expect(screen.getByText('You have not entered any points yet.')).toBeVisible()
    expect(screen.getByLabelText('Day')).toHaveValue('2026-06-10')
    expect(screen.getByLabelText('Day')).toHaveAttribute('max', '2026-06-10')
  })

  test('refused points stay in their fields, each with what is wrong', async () => {
    const values = { day: '2026-06-10', 'hoeren-lesen': '46', name: 'Satz 2', schreiben: '', sprechen: '74,2' }
    actions.savePaper.mockResolvedValue({ errors: { 'hoeren-lesen': true, sprechen: true }, status: 'invalid', values })
    show([])
    await click(screen.getByRole('button', { name: 'Save points' }))

    expect(screen.getByLabelText(/^Listening and reading/)).toHaveValue('46')
    expect(screen.getByLabelText(/^Listening and reading/)).toHaveFocus()
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    expect(screen.getByLabelText(/^Listening and reading/)).toHaveAccessibleDescription(/Enter a whole number from 0 to 45\./)
    expect(screen.getByLabelText(/^Speaking/)).toHaveValue('74,2')
    expect(screen.getByLabelText(/^Speaking/)).toHaveAccessibleDescription(/in steps of half a point/)
    expect(screen.getByLabelText(/^Writing/)).not.toHaveAttribute('aria-invalid', 'true')
  })

  test('with no points at all the first field says so', async () => {
    actions.savePaper.mockResolvedValue({ errors: { points: true }, status: 'invalid', values: { day: '2026-06-10', 'hoeren-lesen': '', name: '', schreiben: '', sprechen: '' } })
    show([])
    await click(screen.getByRole('button', { name: 'Save points' }))
    expect(screen.getByLabelText(/^Listening and reading/)).toHaveFocus()
    expect(screen.getByLabelText(/^Listening and reading/)).toHaveAccessibleDescription(/Enter the points of at least one part\./)
  })

  test('points are corrected in a form that holds them', async () => {
    show([whole])
    await click(screen.getByRole('button', { name: 'Correct: Satz 1' }))
    const card = screen.getByRole('article', { name: 'Satz 1' })
    expect(within(card).getByLabelText(/^Speaking/)).toHaveValue('74.5')
    await click(within(card).getByRole('button', { name: 'Save points' }))
    expect(actions.savePaper.mock.calls[0][0]).toBe(5)
  })

  test('are deleted only after asking', async () => {
    show([whole])
    await click(screen.getByRole('button', { name: 'Delete: Satz 1' }))
    expect(actions.deletePaper).not.toHaveBeenCalled()
    await click(screen.getByRole('button', { name: 'No, keep them' }))
    await click(screen.getByRole('button', { name: 'Delete: Satz 1' }))
    await click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(actions.deletePaper).toHaveBeenCalledExactlyOnceWith(5)
  })

  test('says when deleting did not work', async () => {
    actions.deletePaper.mockRejectedValue(new Error('Failed to fetch'))
    show([whole])
    await click(screen.getByRole('button', { name: 'Delete: Satz 1' }))
    await click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(screen.getByRole('alert')).toHaveTextContent('That could not be deleted. Please try again.')
  })

  test('keeps the German names of the parts in Bangla', () => {
    show([whole], 'bn')
    expect(screen.getAllByText('Hören + Lesen')[0]).toBeVisible()
    expect(screen.getByText('মোট ফলাফল: A2')).toBeVisible()
  })

  test('speaking alone: the latest points per criterion and the speed over time, or not enough yet (#149)', () => {
    show([], 'en', {}, {}, {
      'sprechen-1': {
        answers: 3,
        isEnough: true,
        latest: { criteria: [{ criterion: '1A', max: 5, points: 4 }, { criterion: 'fluency', max: 10, points: 6 }], day: '2026-06-09T10:00:00.000Z' },
        speed: [{ day: '2026-06-01T10:00:00.000Z', wordsPerMinute: 70 }, { day: '2026-06-09T10:00:00.000Z', wordsPerMinute: 95 }],
      },
      'sprechen-2': { answers: 1, isEnough: false, latest: null, speed: [{ day: '2026-06-02T10:00:00.000Z', wordsPerMinute: 60 }] },
      'sprechen-3': {
        answers: 3,
        isEnough: true,
        latest: { criteria: [{ criterion: '3', max: 20, points: 16 }], day: '2026-06-09T10:00:00.000Z' },
        speed: [],
      },
    })
    const first = screen.getByRole('region', { name: 'Sprechen Teil 1' })
    expect(within(first).getByRole('row', { name: /Introducing yourself/ })).toHaveTextContent('4 of 5 points')
    expect(within(first).getByRole('row', { name: /Speaking fluently/ })).toHaveTextContent('6 of 10 points')
    expect(within(first).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Jun 1, 2026: 70 words per minute', 'Jun 9, 2026: 95 words per minute'])
    expect(within(screen.getByRole('region', { name: 'Sprechen Teil 2' })).getByText('not enough yet')).toBeVisible()
    // Teil 3 with the AI partner (#155), next to them: nothing of a conversation is timed.
    const third = screen.getByRole('region', { name: 'Sprechen Teil 3' })
    expect(within(third).getByRole('row', { name: /Planning together/ })).toHaveTextContent('16 of 20 points')
    expect(within(third).queryByText(/words per minute/)).toBeNull()
  })
})

describe('letters on the page Results (#157)', () => {
  const letters: ListedWritingTask[] = [
    { id: 1, isRetired: false, points: 12, pointsBy: 'person', status: 'done', topic: 'wohnen' },
    { id: 2, isRetired: false, points: 16, pointsBy: 'ai', status: 'done', topic: 'arbeit' },
    { id: 3, isRetired: false, points: null, pointsBy: null, status: 'open', topic: 'kinder' },
  ]

  test("count a person's points where they exist, and show the AI's as a practice estimate", () => {
    show([], 'en', {}, {}, nothingSpoken, letters)
    const writing = screen.getByRole('region', { name: 'Your letters (Schreiben)' })
    const rows = within(writing).getAllByRole('row').map((row) => [within(row).getByRole('rowheader').textContent, ...within(row).getAllByRole('cell').map((cell) => cell.textContent)])
    expect(rows).toEqual([
      ['Wohnen', '12 of 20', "A person's points"],
      ['Arbeit', '16 of 20', 'Practice estimate by an AI'],
    ])
  })

  test('says when no letter has points yet, in Bangla too', () => {
    show([], 'bn', {}, {}, nothingSpoken, [letters[2]])
    expect(within(screen.getByRole('region', { name: 'আপনার চিঠি (Schreiben)' })).getByText('এখনো কোনো চিঠিতে পয়েন্ট নেই।')).toBeVisible()
  })
})

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const mockPoints = (hoerenLesen: number, schreiben: null | number, sprechen: null | number) => ({ 'hoeren-lesen': hoerenLesen, hoerenLesenMax: 45, schreiben, sprechen })
const mockOf = (id: number, day: string, attemptNumber: number, points: ReturnType<typeof mockPoints>): MockListed => ({
  attemptNumber,
  day,
  form: { number: 1, title: 'Übungssatz 1' },
  id,
  isWhole: true,
  points,
  result: paperResult(points),
})

describe('mock exams among the results (#151)', () => {
  const first = mockOf(8, '2026-06-05', 1, mockPoints(36, 16, 80))
  const repeat = mockOf(9, '2026-06-08', 2, mockPoints(44, 18, 90))

  test('are listed beside the exams on paper by their day, in the official form, with repeats marked', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <ResultsPageContent listening={{}} mocks={[repeat, first]} papers={[whole, partly]} reading={{}} speaking={nothingSpoken} today="2026-06-10" />
      </NextIntlClientProvider>,
    )
    const cards = within(screen.getByRole('region', { name: 'Your practice exams' })).getAllByRole('article')
    expect(cards.map((card) => card.getAttribute('aria-labelledby'))).toEqual(['mock-9', 'mock-8', 'paper-5', 'paper-4'])
    expect(cards[0]).toHaveTextContent('Repetition')
    expect(cards[1]).not.toHaveTextContent('Repetition')
    expect(within(cards[1]).getByText('Overall result: B1')).toBeInTheDocument()
    expect(within(cards[1]).getByRole('link', { name: 'Result and answers: Übungssatz 1' })).toHaveAttribute('href', '/exams/dtz-b1/mock/8')
  })

  test('points over time: the oldest first, only whole forms, with the pass lines', () => {
    const shortened = { ...mockOf(10, '2026-06-09', 1, mockPoints(4, null, null)), isWhole: false, result: null }
    const series = pointsOverTime([whole, partly], [repeat, first, shortened], 'Practice exam')
    expect(series['hoeren-lesen']).toEqual([
      { day: '2026-05-01', kind: 'paper', name: 'Practice exam', points: 33 },
      { day: '2026-06-01', kind: 'paper', name: 'Satz 1', points: 30 },
      { day: '2026-06-05', kind: 'mock', name: 'Übungssatz 1', points: 36 },
      { day: '2026-06-08', kind: 'repeat', name: 'Übungssatz 1', points: 44 },
    ])
    expect(series.schreiben.map(({ points }) => points)).toEqual([6, 16, 18])

    render(
      <NextIntlClientProvider locale="bn" messages={bnMessages} timeZone="UTC">
        <ResultsPageContent listening={{}} mocks={[repeat, first]} papers={[whole, partly]} reading={{}} speaking={nothingSpoken} today="2026-06-10" />
      </NextIntlClientProvider>,
    )
    const area = screen.getByRole('region', { name: /Hören \+ Lesen|Hören/ })
    expect(area).toHaveTextContent('A2 ২০ নম্বর থেকে, B1 ৩৩ নম্বর থেকে।')
    expect(within(area).getAllByRole('row')).toHaveLength(5)
  })
})

describe('the answer sheets on the page Results (#259)', () => {
  const sheets = {
    results: {
      sheets: [{ day: '2026-06-01', firstParts: ['hoeren-1' as const], id: 7, leftOut: false, parts: ['hoeren-1' as const], right: 3, test: { address: 'Musterbuch', id: 1, name: 'Modelltest 3', prepared: false, source: 'book' as const, videoId: null }, total: 4 }],
      teile: [{ ofLate: null, part: 'hoeren-1' as const, points: [{ day: '2026-06-01', right: 3, sheet: 7, total: 4 }] }],
    },
    tasks: [],
  }

  test('stand there once one is finished; without one the page is as it was', () => {
    const page = (given?: typeof sheets) => (
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <ResultsPageContent listening={{}} papers={[]} reading={{}} sheets={given} speaking={nothingSpoken} today="2026-06-10" />
      </NextIntlClientProvider>
    )
    const { container, rerender } = render(page({ results: { sheets: [], teile: [] }, tasks: [] }))
    const without = container.innerHTML
    rerender(page(undefined))
    expect(container.innerHTML).toBe(without)
    expect(screen.queryByRole('heading', { name: 'Answer sheets' })).not.toBeInTheDocument()

    rerender(page(sheets))
    expect(screen.getByRole('link', { name: /Modelltest 3/ })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/7')
  })
})

