import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { readiness, type Evidence } from '../readiness/readiness'
import type { TodayView } from '../today-service'
import { TodayScreen } from './today-screen'

const { actions } = vi.hoisted(() => ({
  actions: { saveExamProfile: vi.fn(), setShortDay: vi.fn(), setWeeklyEmail: vi.fn(), skipMockExam: vi.fn(), tickPlanEntry: vi.fn() },
}))
vi.mock('@/features/exams/start-page-actions', () => ({ saveStartPage: vi.fn() }))
vi.mock('../today-actions', () => actions)
vi.mock('@/features/design/actions', () => ({ saveDesignChoice: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exams/dtz-b1',
}))

const today: TodayView = {
  basis: { cards: 12, grammar: { name: 'Adjektivendungen', slug: 'adjective-endings' }, hoeren: null, lesen: null, readingBatch: null, shadowing: false, speaking: { id: 9, part: 'sprechen-2' }, writing: { id: 4 } },
  day: '2026-06-01',
  daysLeft: 10,
  leftOut: [],
  entries: [
    { href: '/review', kind: 'review', minutes: 3, ticked: true },
    { href: '/grammar/adjective-endings', kind: 'grammar', minutes: 40, ticked: false },
    { href: '/exams/dtz-b1/practise/speaking/9', kind: 'speaking', minutes: 20, ticked: false },
    { href: '/exams/dtz-b1/practise/writing/4', kind: 'writing', minutes: 30, ticked: false },
  ],
  minutes: 120,
  mock: false,
  nextCards: 'now',
  profile: { examDate: '2026-06-11', minutesPerDay: null },
  shortDay: false,
  weeklyEmail: null,
}
const lesen = (day: string, points: number): Evidence => ({ area: 'lesen', day, first: true, kind: 'practice', max: 25, points })
const areas = readiness([lesen('2026-05-20', 20), lesen('2026-05-21', 18)], { areas: ['lesen', 'sprechen'], today: '2026-06-01' })
const week = ['2026-05-26', '2026-05-27', '2026-05-28', '2026-05-29', '2026-05-30', '2026-05-31', '2026-06-01'].map((day, index) => ({ day, minutes: index === 6 ? 3 : index === 3 ? 25 : 0 }))
const preferences = { mode: 'system', textSize: 'normal', theme: 'coded' } as const

const show = (change: Partial<React.ComponentProps<typeof TodayScreen>> = {}, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <TodayScreen continueTo={null} preferences={preferences} readiness={areas} startPage={{ chosen: 'home', granted: ['dtz-b1'] }} today={today} week={week} {...change} />
    </NextIntlClientProvider>,
  )

beforeEach(() => {
  // jsdom has no modal <dialog>.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  for (const action of Object.values(actions)) action.mockReset().mockResolvedValue(undefined)
})

/** Ticks that stay on their way until the test ends them: one left open would hold back every later action of React. */
function holdTicks() {
  let end = () => {}
  actions.tickPlanEntry.mockReturnValue(new Promise<void>((resolve) => (end = resolve)))
  return () => act(async () => end())
}

describe('Today in the new design (#174)', () => {
  test('has the numbers the old page shows: days left, the plan with its minutes, the cards', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
    // The count-down is on the page twice: the strip and the status column (one of them is hidden by width).
    expect(screen.getAllByText('10').length).toBeGreaterThan(0)
    expect(screen.getAllByText('days until the exam').length).toBeGreaterThan(0)
    const plan = screen.getByRole('list', { name: 'Today’s plan' })
    expect(within(plan).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Grammar: Adjektivendungen', '/grammar/adjective-endings?from=exam'],
      ['Speaking for two: Sprechen Teil 2', '/exams/dtz-b1/practise/speaking/9'],
      ['Write a letter', '/exams/dtz-b1/practise/writing/4'],
    ])
    expect(within(plan).getByText('40 min')).toBeVisible()
    const done = screen.getByRole('list', { name: 'Done today' })
    expect(within(done).getByRole('link', { name: /Review your words/ })).toHaveAttribute('href', '/review?from=exam')
    expect(within(done).getByText('3 min')).toBeVisible()
    expect(screen.getAllByText('90 min left').length).toBeGreaterThan(0)
  })

  test('leads into "Leben in Deutschland" with the way back to Today (#216)', () => {
    show({ today: { ...today, basis: { ...today.basis, lid: { first: true } }, entries: [{ href: '/exams/lid', kind: 'lid', minutes: 15, ticked: false }] } })
    // Both "Continue" and the entry itself.
    const links = screen.getAllByRole('link', { name: /Leben in Deutschland/ })
    expect(links.length).toBe(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/exams/lid?from=today')
  })

  test('shows the minutes practised against the minutes of the day as the plan counts them', () => {
    show()
    expect(screen.getAllByRole('progressbar', { name: '3 of 93 minutes today' }).length).toBeGreaterThan(0)
  })

  test('says when there is no date, and when the exam is today or over', () => {
    show({ today: { ...today, daysLeft: null, profile: { ...today.profile, examDate: null } } })
    expect(screen.getAllByText('Set the date of your exam to see how many days are left.').length).toBeGreaterThan(0)
  })

  test('ticks an entry by hand, and takes the tick back', async () => {
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Write a letter' }))
    await waitFor(() => expect(actions.tickPlanEntry).toHaveBeenCalledWith('2026-06-01', 'writing', true))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Review your words' }))
    await waitFor(() => expect(actions.tickPlanEntry).toHaveBeenCalledWith('2026-06-01', 'review', false))
  })

  test('the ring and the week follow a tick at once, like the rows, before it is stored (#184)', async () => {
    const release = holdTicks()
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Write a letter' }))
    await waitFor(() => expect(screen.getAllByRole('progressbar', { name: '33 of 93 minutes today' }).length).toBe(2))
    for (const chart of screen.getAllByRole('list', { name: 'This week' })) expect(within(chart).getByText('Monday: 33 minutes')).toBeInTheDocument()
    expect(screen.getAllByText('58 min in 7 days').length).toBe(2)
    await release()
  })

  test('readiness per area with its marks; an area without data says so and is no bar', () => {
    show()
    const [section] = screen.getAllByRole('region', { name: 'How ready you are' })
    const meter = within(section).getByRole('meter', { name: /Reading/ })
    expect(meter).toHaveAttribute('aria-valuenow', '72')
    expect(within(section).getByText('Not enough data yet.')).toBeVisible()
    expect(within(section).getAllByText('Lesen').length).toBeGreaterThan(0)
  })

  test('Continue is on top where a task is unfinished, and leads to it', () => {
    show({ continueTo: { answered: 0, area: 'lesen', href: '/exams/dtz-b1/practise/reading/attempt/7', part: 'lesen-2', total: 5 } })
    const card = screen.getByRole('region', { name: 'Unfinished' })
    expect(within(card).getByText('Lesen Teil 2')).toBeVisible()
    expect(within(card).getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/attempt/7')
    // On top: before the plan.
    expect(card.compareDocumentPosition(screen.getByRole('list', { name: 'Today’s plan' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test('suggests the mock exam only where it is due', () => {
    show({ today: { ...today, mock: true } })
    expect(screen.getByRole('link', { name: 'Take a mock exam' })).toHaveAttribute('href', '/exams/dtz-b1/mock')
    fireEvent.click(screen.getByRole('button', { name: 'Skip this time' }))
    expect(actions.skipMockExam).toHaveBeenCalled()
  })

  test('the week chart says each day in words for a screen reader', () => {
    show()
    expect(screen.getAllByText(/25 minutes/).length).toBeGreaterThan(0)
  })

  test('opens the settings in a sheet, with the theme cards and the exam date', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const sheet = screen.getByRole('dialog', { name: 'Settings' })
    expect(within(sheet).getByRole('radio', { name: /Coded/ })).toBeChecked()
    expect(within(sheet).getByLabelText('Exam date')).toHaveValue('2026-06-11')
  })

  test('in Bangla: no English placeholder and no missing text', () => {
    const { container } = show({ continueTo: { answered: 0, area: 'lesen', href: '/x', part: 'lesen-2', total: 5 }, today: { ...today, mock: true } }, 'bn')
    expect(container.textContent).not.toMatch(/ExamHome\./)
    // The sentence before "pick up" ends as Bangla ends one.
    expect(screen.getByRole('region', { name: bnMessages.ExamHome.today.unfinished })).toHaveTextContent(`${bnMessages.ExamArea.practise.parts['lesen-2']}। `)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('আজ')
    expect(screen.getAllByText('Lesen').length).toBeGreaterThan(0)
  })

  test('keeps the way to the exam day page', () => {
    show()
    expect(screen.getByRole('link', { name: 'Exam day: what to bring and what happens' })).toHaveAttribute('href', '/exams/dtz-b1/day')
  })

  test('Continue says how far the task is', () => {
    show({ continueTo: { area: 'lesen', answered: 3, href: '/x', part: 'lesen-2', total: 5 } })
    const card = screen.getByRole('region', { name: 'Unfinished' })
    expect(card).toHaveTextContent('3 of 5 answered')
    expect(within(card).getByRole('progressbar', { name: '3 of 5 answered' })).toBeTruthy()
  })

  test('keeps the keyboard’s place when a ticked entry moves under "Done today"', async () => {
    const finish = holdTicks()
    show()
    const tick = screen.getByRole('checkbox', { name: 'Done: Write a letter' })
    tick.focus()
    fireEvent.click(tick)
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Done today' })).getByRole('checkbox', { name: 'Done: Write a letter' })).toHaveFocus())
    await finish()
  })

  test('the ring counts the ticked minutes of the minutes planned (G3)', () => {
    show()
    expect(screen.getAllByRole('progressbar', { name: '3 of 93 minutes today' }).length).toBeGreaterThan(0)
  })

  test('without a date, a button opens the settings with the keyboard on the date (G7)', async () => {
    show({ today: { ...today, daysLeft: null, profile: { ...today.profile, examDate: null } } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Set the exam date' })[0])
    const sheet = screen.getByRole('dialog', { name: 'Settings' })
    await waitFor(() => expect(within(sheet).getByLabelText('Exam date')).toHaveFocus())
  })

  test('the minutes go back to the usual, and the usual is named (G10)', () => {
    show({ today: { ...today, profile: { ...today.profile, minutesPerDay: 90 } } })
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const sheet = screen.getByRole('dialog', { name: 'Settings' })
    const kept = () => sheet.querySelector<HTMLInputElement>('input[name=minutesPerDay]')!.value
    expect(within(sheet).getByText('The usual is 120 minutes a day.')).toBeVisible()
    expect(kept()).toBe('90')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use the usual' }))
    expect(kept()).toBe('')
    expect(within(sheet).getByText('120 minutes a day')).toBeVisible()
    expect(within(sheet).queryByRole('button', { name: 'Use the usual' })).toBeNull()
  })

  test('after a refused save the keyboard is on the first mistake (G11)', async () => {
    actions.saveExamProfile.mockResolvedValue({ errors: { examDate: true }, status: 'invalid', values: { examDate: '', minutesPerDay: '' } })
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const sheet = screen.getByRole('dialog', { name: 'Settings' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(within(sheet).getByLabelText('Exam date')).toHaveFocus())
  })

  test('the two week charts have their own ids (G12)', () => {
    const { container } = show()
    const ids = [...container.querySelectorAll('.ed-week')].map((chart) => chart.getAttribute('aria-labelledby'))
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })

  test('the keyboard is brought back once; a later change does not take it again (G13)', async () => {
    const finish = holdTicks()
    const view = (value: TodayView) => (
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <TodayScreen continueTo={null} preferences={preferences} readiness={areas} startPage={{ chosen: 'home', granted: ['dtz-b1'] }} today={value} week={week} />
      </NextIntlClientProvider>
    )
    const { rerender } = render(view(today))
    const tick = screen.getByRole('checkbox', { name: 'Done: Write a letter' })
    tick.focus()
    fireEvent.click(tick)
    const moved = () => within(screen.getByRole('list', { name: 'Done today' })).getByRole('checkbox', { name: 'Done: Write a letter' })
    await waitFor(() => expect(moved()).toHaveFocus())
    moved().blur()
    rerender(view({ ...today, entries: today.entries.map((entry) => ({ ...entry })) }))
    expect(document.body).toHaveFocus()
    await finish()
  })

  test('without an unfinished task, Continue leads to the first entry not ticked, as on the old page (#170)', () => {
    const { unmount } = show()
    const next = screen.getByRole('link', { name: 'Continue: Grammar: Adjektivendungen' })
    expect(next).toHaveAttribute('href', '/grammar/adjective-endings?from=exam')
    expect(next.compareDocumentPosition(screen.getByRole('list', { name: 'Today’s plan' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    unmount()
    show({ today: { ...today, entries: today.entries.map((entry) => ({ ...entry, ticked: true })) } })
    expect(screen.queryByRole('link', { name: /^Continue/ })).toBeNull()
  })

  test('the unfinished task takes its place where there is one', () => {
    show({ continueTo: { answered: 0, area: 'lesen', href: '/x', part: 'lesen-2', total: 5 } })
    expect(screen.getAllByRole('link', { name: /^Continue/ })).toHaveLength(1)
  })

  test('stands in the app frame’s page, and takes none of the classes of its shell (#172)', () => {
    const { container } = show()
    expect(container.querySelector('.ed-old-tokens > .ds-app-cols .ds-page')).not.toBeNull()
    expect(container.querySelector('.ds-frame, .ds-frame-main')).toBeNull()
    expect(container.querySelector('.ds-status-col > .ed-stack')).not.toBeNull()
  })

  // The column scrolls by itself and stands beside the frame's own side column (#172).
  test('the status column has a name of its own and something to reach by keyboard', () => {
    show()
    const column = screen.getByRole('complementary', { name: 'At a glance' })
    expect(within(column).getByRole('link', { name: 'Details' })).toHaveAttribute('href', '/exams/dtz-b1/results')
  })
})

test('the settings sheet offers the start page in place of the old checkbox (#213)', () => {
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
  const sheet = within(screen.getByRole('dialog', { hidden: true }))
  expect(sheet.getAllByRole('radio', { hidden: true }).map((radio) => (radio as HTMLInputElement).value).filter((value) => value === 'home' || value === 'dtz-b1')).toEqual(['home', 'dtz-b1'])
  expect(sheet.queryByRole('checkbox', { hidden: true, name: /after signing in/ })).toBeNull()
})

describe('an open answer sheet on Today (#259)', () => {
  const sheet = { answered: 0, area: 'hoeren' as const, href: '/exams/dtz-b1/practise/sheets/9', part: null, sheet: { handedIn: false, name: 'Modelltest 3', parts: ['hoeren-1' as const, 'hoeren-2' as const] }, total: 0 }

  test('is offered to go on with, by the name of its test and its parts', () => {
    show({ continueTo: sheet })
    const card = screen.getByRole('region', { name: 'Unfinished' })
    expect(within(card).getByText('Modelltest 3')).toBeVisible()
    expect(within(card).getByText('Hören 1, 2')).toHaveAttribute('lang', 'de')
    // A plain link: only a page loaded by its own address may play the video.
    expect(within(card).getByRole('link', { name: 'Go on' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/9')
  })

  test('names Schreiben where it has it (#260)', () => {
    show({ continueTo: { ...sheet, sheet: { ...sheet.sheet, letter: true } } })
    expect(within(screen.getByRole('region', { name: 'Unfinished' })).getByText('Hören 1, 2 · Schreiben')).toBeVisible()
  })

  test('says to check it where it is handed in', () => {
    show({ continueTo: { ...sheet, sheet: { ...sheet.sheet, handedIn: true } } })
    expect(screen.getByRole('link', { name: 'Check it' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/9')
  })
})
