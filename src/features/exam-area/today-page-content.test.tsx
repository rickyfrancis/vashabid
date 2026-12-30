import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { TodayPageContent } from './today-page-content'
import type { TodayView } from './today-service'

const { actions } = vi.hoisted(() => ({ actions: { saveExamProfile: vi.fn(), setShortDay: vi.fn(), setWeeklyEmail: vi.fn(), skipMockExam: vi.fn(), tickPlanEntry: vi.fn() } }))
vi.mock('./today-actions', () => actions)
vi.mock('@/features/exams/start-page-actions', () => ({ saveStartPage: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a data-router-link="" href={String(href)} {...props}>
      {children}
    </a>
  ),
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
const show = (change: Partial<TodayView> = {}, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <TodayPageContent startPage={{ chosen: 'dtz-b1', granted: ['dtz-b1'] }} today={{ ...today, ...change }} />
    </NextIntlClientProvider>,
  )

beforeEach(() => {
  actions.saveExamProfile.mockReset()
  actions.tickPlanEntry.mockReset().mockResolvedValue(undefined)
  actions.setShortDay.mockReset().mockResolvedValue(undefined)
})

describe('the page Today (#136)', () => {
  test('shows the plan with its minutes, each entry leading to its page', () => {
    show()
    const plan = screen.getByRole('list', { name: 'Your plan for today' })
    expect(within(plan).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Review your words', '/review?from=exam'],
      ['Grammar: Adjektivendungen', '/grammar/adjective-endings?from=exam'],
      ['Speaking for two: Sprechen Teil 2', '/exams/dtz-b1/practise/speaking/9'],
      ['Write a letter', '/exams/dtz-b1/practise/writing/4'],
    ])
    expect(within(plan).getByText('12 cards today')).toBeVisible()
    expect(within(plan).getByText('40 min')).toBeVisible()
    expect(screen.getByText('About 93 of 120 minutes')).toBeVisible()
  })

  test('"Continue" stands on top and leads to the first entry that is not ticked off yet (#170)', () => {
    show()
    expect(screen.getByRole('link', { name: 'Continue: Grammar: Adjektivendungen' })).toHaveAttribute('href', '/grammar/adjective-endings?from=exam')
    // On top: before the plan itself.
    const plan = screen.getByRole('list', { name: 'Your plan for today' })
    expect(screen.getByRole('link', { name: /^Continue/ }).compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    document.body.innerHTML = ''
    show({ entries: today.entries.map((entry) => ({ ...entry, ticked: true })) })
    expect(screen.queryByRole('link', { name: /^Continue/ })).toBeNull()
  })

  test('leads into "Leben in Deutschland" with the way back to Today (#216)', () => {
    show({ basis: { ...today.basis, lid: { first: true } }, entries: [{ href: '/exams/lid', kind: 'lid', minutes: 15, ticked: false }] })
    // Both "Continue" and the entry itself.
    const links = screen.getAllByRole('link', { name: /Leben in Deutschland/ })
    expect(links.length).toBe(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/exams/lid?from=today')
  })

  test('a reading task is named by its part (#139)', () => {
    const entries = [{ href: '/exams/dtz-b1/practise/reading/21', kind: 'lesen' as const, minutes: 20, ticked: false }]
    show({ basis: { ...today.basis, lesen: { id: 21, part: 'lesen-4' } }, entries })
    expect(screen.getByRole('link', { name: 'Reading task: Lesen Teil 4' })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/21')
  })

  test.each([
    ['en', 'Listening task: Hören Teil 2'],
    ['bn', 'শোনার টাস্ক: Hören Teil 2'],
  ] as const)('names the listening task of the day by its part (#146, %s)', (locale, name) => {
    show({ basis: { ...today.basis, hoeren: { id: 31, part: 'hoeren-2' } }, entries: [{ href: '/exams/dtz-b1/practise/listening/31', kind: 'hoeren', minutes: 10, ticked: false }] }, locale)
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/exams/dtz-b1/practise/listening/31')
  })

  test.each([
    ['en', 'now', '12 cards today'],
    ['en', '2026-06-01T16:10:00.000Z', '12 cards today, the next from 18:10'],
    ['en', null, '12 cards today, none left'],
    ['bn', 'now', 'আজ ১২টি কার্ড'],
    ['bn', '2026-06-01T16:10:00.000Z', 'আজ ১২টি কার্ড, পরেরটি ১৮:১০ থেকে'],
    ['bn', null, 'আজ ১২টি কার্ড, আর বাকি নেই'],
  ] as const)('says what is true of the cards before somebody goes there (%s, %s)', (locale, nextCards, text) => {
    show({ nextCards }, locale)
    expect(screen.getByText(text)).toBeVisible()
  })

  test('shadowing opens as a page of its own, or the browser would not give it the microphone', () => {
    show({ entries: [{ href: '/shadowing', kind: 'shadowing', minutes: 5, ticked: false }] })
    const link = screen.getByRole('link', { name: 'Listen and repeat sentences' })
    expect(link).toHaveAttribute('href', '/en/shadowing?from=exam')
    expect(link).not.toHaveAttribute('data-router-link')
  })

  test('says what there is no time for, and how long it takes', () => {
    const leftOut = [{ kind: 'grammar', minutes: 15 }, { kind: 'speaking', minutes: 10 }] as const
    show({ entries: today.entries.slice(0, 1), leftOut: [...leftOut] })
    const more = screen.getByRole('list', { name: 'With more time also:' })
    expect(within(more).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Grammar: Adjektivendungen, from 15 min', 'Speaking for two: Sprechen Teil 2, from 10 min'])
  })

  test.each([
    [10, '10 days until the exam'],
    [1, '1 day until the exam'],
    [0, 'Today is the exam. Good luck!'],
    [-1, 'The exam was on June 11, 2026.'],
    [null, 'Set the date of your exam to see how many days are left.'],
  ])('with %s days left it says: %s', (daysLeft, text) => {
    show({ daysLeft })
    expect(screen.getByText(text)).toBeVisible()
  })

  test('an entry is ticked off and back', async () => {
    show()
    expect(screen.getByRole('checkbox', { name: 'Done: Review your words' })).toBeChecked()
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Grammar: Adjektivendungen' })))
    expect(actions.tickPlanEntry).toHaveBeenCalledExactlyOnceWith('2026-06-01', 'grammar', true)
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Review your words' })))
    expect(actions.tickPlanEntry).toHaveBeenLastCalledWith('2026-06-01', 'review', false)
  })

  test('a tick that could not be kept is taken back, and the page says so', async () => {
    actions.tickPlanEntry.mockRejectedValue(new Error('Failed to fetch'))
    show()
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Grammar: Adjektivendungen' })))
    expect(screen.getByRole('alert')).toHaveTextContent('That could not be saved. Please try again.')
    expect(screen.getByRole('checkbox', { name: 'Done: Grammar: Adjektivendungen' })).not.toBeChecked()
  })

  test('a short day is chosen for today', async () => {
    show()
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: /^Short day/ })))
    expect(actions.setShortDay).toHaveBeenCalledExactlyOnceWith('2026-06-01', true)
  })

  test('says when everything is done, and when there is nothing to do', () => {
    show({ entries: today.entries.map((entry) => ({ ...entry, ticked: true })) }).unmount()
    show({ entries: today.entries.map((entry) => ({ ...entry, ticked: true })) })
    expect(screen.getByText('You have done everything for today.')).toBeVisible()
    document.body.innerHTML = ''
    show({ entries: [] })
    expect(screen.getByText('There is nothing to do right now. Have a look at Practise.')).toBeVisible()
  })

  test('the settings show what is set, and the usual minutes where nothing is', () => {
    show()
    expect(screen.getByLabelText('Exam date')).toHaveValue('2026-06-11')
    expect(screen.getByLabelText('Minutes a day')).toHaveValue('')
    expect(screen.getByText('Empty: 120 minutes.')).toBeInTheDocument()
    // Where to start is the account's start page (#213), no longer a checkbox of the exam.
    expect(screen.getByRole('radio', { name: 'DTZ B1' })).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: /after signing in/ })).toBeNull()
  })

  test('what could not be saved stays in its field, with what is wrong about it', async () => {
    actions.saveExamProfile.mockResolvedValue({ errors: { minutesPerDay: true }, status: 'invalid', values: { examDate: '2026-07-01', minutesPerDay: '5' } })
    show()
    fireEvent.change(screen.getByLabelText('Minutes a day'), { target: { value: '5' } })
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })))

    const minutes = screen.getByLabelText('Minutes a day')
    expect(minutes).toHaveValue('5')
    expect(minutes).toBeInvalid()
    expect(minutes).toHaveFocus()
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a whole number from 10 to 600')
    expect(minutes).toHaveAccessibleDescription(/Enter a whole number from 10 to 600/)
    expect(screen.getByLabelText('Exam date')).toHaveValue('2026-07-01')
  })

  test('says that the settings were saved', async () => {
    actions.saveExamProfile.mockResolvedValue({ status: 'saved' })
    show()
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Save' })))
    expect(screen.getAllByRole('status').map((status) => status.textContent)).toContain('Saved.')
  })

  test('speaks Bangla, with the German name of the topic', () => {
    show({}, 'bn')
    expect(screen.getByRole('link', { name: 'ব্যাকরণ: Adjektivendungen' })).toBeVisible()
  })
})

describe('a suggested mock exam (#161)', () => {
  test('stands apart from the plan, leads to the mock exams and can be skipped', async () => {
    show({ mock: true })
    const suggestion = screen.getByRole('region', { name: 'A mock exam this week' })
    expect(within(suggestion).getByRole('link', { name: 'Take a mock exam' })).toHaveAttribute('href', '/exams/dtz-b1/mock')
    await act(async () => void fireEvent.click(within(suggestion).getByRole('button', { name: 'Skip this time' })))
    // The server takes the day: a page left open since yesterday skips nothing of the wrong day.
    expect(actions.skipMockExam).toHaveBeenCalledWith()
  })

  test('is not there without a suggestion', () => {
    show()
    expect(screen.queryByRole('region', { name: 'A mock exam this week' })).toBeNull()
  })

  test('in Bangla', () => {
    show({ mock: true }, 'bn')
    expect(screen.getByRole('region', { name: 'এই সপ্তাহে একটি মক পরীক্ষা' })).toBeVisible()
  })
})

describe('the weekly email in the exam settings (#161)', () => {
  test('off by default; switched on and off, each change kept and said', async () => {
    actions.setWeeklyEmail.mockReset().mockResolvedValue(undefined)
    show({ weeklyEmail: { confirmed: true, on: false } })
    const box = screen.getByRole('checkbox', { name: 'Weekly email: a summary of your week' })
    expect(box).not.toBeChecked()
    await act(async () => void fireEvent.click(box))
    expect(actions.setWeeklyEmail).toHaveBeenCalledWith(true)
    expect(box).toBeChecked()
    expect(screen.getByText('The weekly email is on.')).toBeInTheDocument()
    await act(async () => void fireEvent.click(box))
    expect(actions.setWeeklyEmail).toHaveBeenLastCalledWith(false)
    expect(screen.getByText('The weekly email is off.')).toBeInTheDocument()
  })

  test('not there where the site sends no email', () => {
    show({ weeklyEmail: null })
    expect(screen.queryByRole('checkbox', { name: /Weekly email/ })).toBeNull()
  })

  test('in Bangla', () => {
    show({ weeklyEmail: { confirmed: true, on: true } }, 'bn')
    expect(screen.getByRole('checkbox', { name: 'সাপ্তাহিক ইমেইল: আপনার সপ্তাহের সারসংক্ষেপ' })).toBeChecked()
  })

  test('without a confirmed address it cannot be switched on, and says why and how', () => {
    show({ weeklyEmail: { confirmed: false, on: false } })
    const box = screen.getByRole('checkbox', { name: 'Weekly email: a summary of your week' })
    expect(box).toBeDisabled()
    expect(box).not.toBeChecked()
    expect(screen.getByText(/goes only to a confirmed email address\. Confirm yours with the link we sent you/)).toBeInTheDocument()
  })
})

describe('an open answer sheet on the page Today (#259)', () => {
  const sheet = { handedIn: false, id: 9, parts: ['lesen-1' as const], test: { address: 'Musterbuch', id: 1, name: 'Modelltest 3', prepared: false, source: 'book' as const, videoId: null } }
  const page = (given: null | typeof sheet) => (
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <TodayPageContent sheet={given} startPage={{ chosen: 'dtz-b1', granted: ['dtz-b1'] }} today={today} />
    </NextIntlClientProvider>
  )

  test('stands above the plan; without one the page is as it was', () => {
    const { container, rerender } = render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <TodayPageContent startPage={{ chosen: 'dtz-b1', granted: ['dtz-b1'] }} today={today} />
      </NextIntlClientProvider>,
    )
    const without = container.innerHTML.replace(/_r_\w+_/g, 'id')
    rerender(page(null))
    expect(container.innerHTML.replace(/_r_\w+_/g, 'id')).toBe(without)
    rerender(page(sheet))
    const card = screen.getByRole('region', { name: 'Unfinished answer sheet' })
    expect(within(card).getByText('Modelltest 3')).toBeVisible()
    expect(within(card).getByRole('link', { name: 'Go on: Modelltest 3' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/9')
  })

  test('names Schreiben where it has it (#260)', () => {
    render(page({ ...sheet, letter: true } as typeof sheet))
    expect(within(screen.getByRole('region', { name: 'Unfinished answer sheet' })).getByText('Lesen 1 · Schreiben')).toBeVisible()
  })
})
