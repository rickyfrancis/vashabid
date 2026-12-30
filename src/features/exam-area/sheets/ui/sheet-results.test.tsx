import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import type { ListedSheet, SheetResults } from '../types'
import { SheetResultsSection } from './sheet-results'

vi.mock('@/features/i18n/navigation', () => ({ Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a> }))

const test_ = (name: string, id: number) => ({ address: 'Musterbuch', id, name, prepared: false, source: 'book' as const, videoId: null })
const listed = (id: number, more: Partial<ListedSheet> = {}): ListedSheet => ({ day: '2026-06-01', firstParts: more.parts ?? ['hoeren-1'], id, leftOut: false, parts: ['hoeren-1'], right: 3, test: test_(`Test ${id}`, id), total: 4, ...more })

const results: SheetResults = {
  sheets: [
    listed(9, { day: '2026-06-03', leftOut: true }),
    listed(8, { day: '2026-06-02', firstParts: [] }),
    listed(7, { parts: ['hoeren-1', 'lesen-4'], right: 4, total: 7 }),
  ],
  teile: [
    { ofLate: { right: 5, total: 12 }, part: 'hoeren-1', points: [{ day: '2026-06-01', right: 1, sheet: 7, total: 4 }, { day: '2026-06-02', right: 4, sheet: 8, total: 4 }] },
    { ofLate: null, part: 'lesen-4', points: [{ day: '2026-06-01', right: 1, sheet: 7, total: 3 }] },
  ],
}

/** The practice tasks in the order Practise offers them. */
const tasks = [{ id: 3, part: 'hoeren-1' as const }, { id: 4, part: 'hoeren-1' as const }, { id: 5, part: 'lesen-4' as const }]

const show = (shown: SheetResults = results) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <SheetResultsSection results={shown} tasks={tasks} />
    </NextIntlClientProvider>,
  )

describe('the answer sheets on the Results page (#259)', () => {
  test('are not there before the first one is finished', () => {
    const { container } = show({ sheets: [], teile: [] })
    expect(container).toBeEmptyDOMElement()
  })

  test('stand there with day, test, parts, points and the try, each leading to its sheet', () => {
    show()
    const list = screen.getByRole('list', { name: 'Answer sheets' })
    const rows = within(list).getAllByRole('link')
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/en/exams/dtz-b1/practise/sheets/9', '/en/exams/dtz-b1/practise/sheets/8', '/en/exams/dtz-b1/practise/sheets/7'])
    expect(rows[0]).toHaveTextContent('Test 9')
    expect(rows[0]).toHaveTextContent('Jun 3, 2026')
    expect(rows[0]).toHaveTextContent('Left out, counts nowhere')
    expect(rows[1]).toHaveTextContent('Repeat, not counted')
    expect(rows[2]).toHaveTextContent('Hören 1 · Lesen 4')
    expect(rows[2]).toHaveTextContent('4 of 7 right')
    expect(rows[2]).toHaveTextContent('First try')
  })

  test('name the Teile that counted of a sheet done before only in part', () => {
    const parts = ['hoeren-1', 'hoeren-2', 'hoeren-3', 'lesen-4'] as const
    show({ ...results, sheets: [listed(5, { firstParts: ['hoeren-2', 'hoeren-3', 'lesen-4'], parts: [...parts] })] })
    const row = within(screen.getByRole('list', { name: 'Answer sheets' })).getByRole('link')
    expect(row).toHaveTextContent('Counted: Hören 2, 3 · Lesen 4')
    expect(within(row).getByText('Hören 2, 3 · Lesen 4')).toHaveAttribute('lang', 'de')
    expect(row).not.toHaveTextContent('First try')
    expect(row).not.toHaveTextContent('Repeat, not counted')
  })

  test('name the weakest Teil with what that is based on, and lead to its practice', () => {
    show()
    const weakest = screen.getByRole('region', { name: 'Weakest of late: Hören Teil 1' })
    expect(within(weakest).getByText('5 of 12 right (41 %), based on 12 questions.')).toBeInTheDocument()
    expect(within(weakest).getByRole('link', { name: 'Practise Hören Teil 1' })).toHaveAttribute('href', '/exams/dtz-b1/practise/listening/3')
  })

  test('name none where nothing is below the line, or nothing has enough', () => {
    show({ ...results, teile: [{ ...results.teile[0], ofLate: { right: 12, total: 12 } }] })
    expect(screen.getByText('Every part with enough answers is at the B1 line or above.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Practise/ })).not.toBeInTheDocument()
  })

  test('say so where nothing has enough answers yet', () => {
    show({ ...results, teile: [results.teile[1]] })
    expect(screen.getByText('Not enough answers yet to name your weakest part: it takes 8 questions of a part.')).toBeInTheDocument()
  })

  test('draw each Teil over time, described for a screen reader, with a table that says the same', () => {
    show()
    const card = screen.getByRole('region', { name: 'Hören Teil 1' })
    expect(within(card).getByText('Of late: 5 of 12 right (41 %)')).toBeInTheDocument()
    expect(within(card).getByRole('img', { name: 'Hören Teil 1: 2 first tries, the latest 100 % right. The B1 line is at 73 %.' })).toBeInTheDocument()
    const rows = within(within(card).getByRole('table', { hidden: true })).getAllByRole('row', { hidden: true }).map((row) => row.textContent)
    expect(rows).toEqual(['DayTestResult', 'Jun 1, 2026Test 71 of 4 (25 %)', 'Jun 2, 2026Test 84 of 4 (100 %)'])
    expect(within(screen.getByRole('region', { name: 'Lesen Teil 4' })).getByText('Not enough yet: it takes 8 questions of this part.')).toBeInTheDocument()
  })
})

describe('a sheet with Schreiben on the Results page (#260)', () => {
  const written = (id: number, more: Partial<ListedSheet> = {}) => listed(id, { letter: true, schreiben: { first: true, points: 14 }, ...more })
  const only = (sheet: ListedSheet) => {
    show({ sheets: [sheet], teile: [] })
    return within(screen.getByRole('list', { name: 'Answer sheets' })).getByRole('link')
  }

  test('names Schreiben and its points beside the others, never added to them', () => {
    const row = only(written(6))
    expect(row).toHaveTextContent('Hören 1 · Schreiben')
    expect(row).toHaveTextContent('3 of 4 right')
    expect(row).toHaveTextContent('Schreiben: 14 of 20 points')
    expect(row).toHaveTextContent('First try')
  })

  test('has no score of Hören and Lesen where it had Schreiben alone', () => {
    const row = only(written(6, { firstParts: [], parts: [], right: 0, total: 0 }))
    expect(row).toHaveTextContent('Schreiben: 14 of 20 points')
    expect(row).not.toHaveTextContent('0 of 0')
    expect(row).toHaveTextContent('First try')
  })

  test.each<[string, Partial<ListedSheet>, string]>([
    ['the Teile are repeats and the letter is a first try', { firstParts: [] }, 'Counted: Schreiben'],
    ['the letter alone is a repeat', { schreiben: { first: false, points: 14 } }, 'Counted: Hören 1'],
  ])('says what counted where %s', (_when, more, counted) => {
    const row = only(written(6, more))
    expect(row).toHaveTextContent(counted)
    expect(row).not.toHaveTextContent('First try')
    expect(row).not.toHaveTextContent('Repeat, not counted')
  })

  test('is a repeat where all of it is, the letter too', () => {
    expect(only(written(6, { firstParts: [], schreiben: { first: false, points: 14 } }))).toHaveTextContent('Repeat, not counted')
  })

  test.each<[string, Partial<ListedSheet>]>([
    ['nothing was written on a sheet with Schreiben alone', { firstParts: [], parts: [], schreiben: null, total: 0 }],
    ['the Teile are repeats and the first letter has no grade yet', { firstParts: [], schreiben: { first: true, points: null } }],
  ])('claims no try where %s', (_when, more) => {
    const row = only(written(6, more))
    for (const words of ['First try', 'Repeat, not counted', 'Counted:', 'points']) expect(row).not.toHaveTextContent(words)
  })

  test('draws no parts over time where only letters are done', () => {
    only(written(6, { firstParts: [], parts: [], total: 0 }))
    expect(screen.queryByRole('heading', { name: 'Each part over time' })).not.toBeInTheDocument()
  })
})
