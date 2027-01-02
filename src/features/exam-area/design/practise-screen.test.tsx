import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { PractiseScreen } from './practise-screen'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exams/dtz-b1/practise',
}))

const task = (id: number, part: string, timesDone: number) => ({ id, part, topic: 'arbeit', timesDone })

const base = {
  reading: {
    again: [],
    doneToday: [],
    firstTry: {},
    open: [],
    tasks: [task(1, 'lesen-1', 1), task(2, 'lesen-1', 0), task(3, 'lesen-2', 0)],
  },
  listening: { again: [], doneToday: [], firstTry: {}, open: [], tasks: [] },
  letters: [],
  tasks: [{ id: 10, part: 'sprechen-1' as const, topic: 'arbeit', timesDone: 0 }],
  mock: null as number | null,
}

const show = (change: Record<string, unknown> = {}) => render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC"><PractiseScreen {...(base as unknown as React.ComponentProps<typeof PractiseScreen>)} {...change} /></NextIntlClientProvider>)

const rowOf = (link: HTMLElement) => link.closest('li') as HTMLElement

describe('PractiseScreen', () => {
  test('shows the heading and the show filter', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Practise' })).toBeDefined()
    const group = screen.getByRole('radiogroup', { name: 'Show' })
    for (const name of ['All', 'Lesen', 'Hören', 'Schreiben', 'Sprechen']) {
      expect(within(group).getByRole('radio', { name })).toBeDefined()
    }
    expect(within(group).getByRole('radio', { name: 'All' })).toBeChecked()
  })

  test('counts each reading part and links to the first of its tasks', () => {
    show()
    const part1 = screen.getByRole('link', { name: /Lesen Teil 1/ })
    expect(part1).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/1')
    expect(within(rowOf(part1)).getByText('1 of 2 done')).toBeDefined()
    const part2 = screen.getByRole('link', { name: /Lesen Teil 2/ })
    expect(part2).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/3')
    expect(within(rowOf(part2)).getByText('0 of 1 done')).toBeDefined()
  })

  test('filters the rows by the chosen radio', () => {
    show()
    const group = screen.getByRole('radiogroup', { name: 'Show' })
    fireEvent.click(within(group).getByRole('radio', { name: 'Sprechen' }))
    expect(screen.queryByRole('link', { name: /Lesen Teil 1/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Sprechen Teil 1/ })).toBeDefined()
    fireEvent.click(within(group).getByRole('radio', { name: 'All' }))
    expect(screen.getByRole('link', { name: /Lesen Teil 1/ })).toBeDefined()
    expect(screen.getByRole('link', { name: /Sprechen Teil 1/ })).toBeDefined()
  })

  test('links to an unfinished reading attempt', () => {
    show({ reading: { ...base.reading, open: [{ answered: 1, attempt: 7, part: 'lesen-2', total: 3 }] } })
    expect(screen.getByRole('link', { name: /Unfinished.*Lesen Teil 2/ })).toHaveAttribute(
      'href',
      '/exams/dtz-b1/practise/reading/attempt/7',
    )
  })

  test('links to the mock exam', () => {
    const { unmount } = show({ mock: 12 })
    expect(screen.getByRole('link', { name: 'Go on with the mock exam' })).toHaveAttribute('href', '/exams/dtz-b1/mock/12')
    unmount()
    show({ mock: null })
    expect(screen.getByRole('link', { name: 'To the mock exams' })).toHaveAttribute('href', '/exams/dtz-b1/mock')
  })

  test('offers what was wrong to do again', () => {
    show({ reading: { ...base.reading, again: [{ id: 4, part: 'lesen-3', topic: 'arbeit', items: 2 }] } })
    const again = screen.getByRole('list', { name: 'Do again what was wrong' })
    const link = within(again).getByRole('link', { name: /Lesen Teil 3: Arbeit/ })
    expect(link).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/4')
    expect(link).toHaveTextContent('2 questions')
  })

  test('keeps every task of a part to choose from', () => {
    const { container } = show()
    expect(screen.getAllByText('All tasks (2)').length).toBeGreaterThan(0)
    const textOf = (href: string) => [...container.querySelectorAll(`a[href="${href}"]`)].map((link) => link.textContent).join(' ')
    expect(textOf('/exams/dtz-b1/practise/reading/1')).toContain('Done on 1 day')
    expect(textOf('/exams/dtz-b1/practise/reading/2')).toContain('Not done yet')
  })

  test('keeps each letter with its status and points', () => {
    const { container } = show({ letters: [{ id: 31, topic: 'arbeit', status: 'done', isRetired: false, points: 14, pointsBy: 'person' }] })
    const links = [...container.querySelectorAll('a[href="/exams/dtz-b1/practise/writing/31"]')]
    expect(links.map((link) => link.textContent).join(' ')).toContain('14 of 20 points from a person')
  })

  test('the row of a letter task shows where the idea for its topic came from, where it is named (#282)', () => {
    const letter = { isRetired: false, points: null, pointsBy: null, status: 'new' }
    show({ letters: [{ ...letter, id: 31, topic: 'arbeit', topicIdea: 'Beispiel-Verlag' }, { ...letter, id: 32, topic: 'wohnen', topicIdea: null }] })
    const rows = screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.includes('/writing/3') && link.closest('details'))
    expect(rows.map((row) => row.textContent?.includes('Topic idea: Beispiel-Verlag'))).toEqual([true, false])
  })

  test('offers dictation only where there are listening tasks (G8)', () => {
    const { unmount } = show()
    expect(screen.queryByRole('link', { name: 'Dictation' })).toBeNull()
    unmount()
    show({ listening: { ...base.listening, tasks: [task(20, 'hoeren-1', 0)] } })
    expect(screen.getByRole('link', { name: 'Dictation' })).toBeDefined()
  })

  test('a part row leads to the first of its tasks, as the old page: the begun one first (G9)', () => {
    show({ reading: { ...base.reading, tasks: [task(5, 'lesen-1', 1), task(6, 'lesen-1', 0)] } })
    expect(screen.getByRole('link', { name: /Lesen Teil 1/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/5')
  })

  test('a retired letter that is done has no row to open (G9)', () => {
    const letter = { id: 30, isRetired: true, points: null, pointsBy: null, status: 'done', topic: 'arbeit' }
    show({ letters: [letter] })
    expect(screen.queryByRole('link', { name: /Letter or e-mail|Schreiben/ })).toBeNull()
  })

  test('a folded list keeps a marker that it opens (G15)', () => {
    const { container } = show()
    for (const summary of container.querySelectorAll('summary')) expect(summary.querySelector('.ed-disclosure')).not.toBeNull()
  })
})

describe('the way to Learning (#206)', () => {
  test('is a switch at the top, on Practise', () => {
    show()
    const nav = screen.getByRole('navigation', { name: 'Practise or Learning' })
    expect(within(nav).getByRole('link', { name: 'Practise' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Practise' })).toHaveAttribute('href', '/exams/dtz-b1/practise')
    expect(within(nav).getByRole('link', { name: 'Learning' })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning')
    expect(within(nav).getByRole('link', { name: 'Learning' })).not.toHaveAttribute('aria-current')
  })

  test('has a short link to Learning for Schreiben with what has been studied', () => {
    show({ study: { letters: { studied: 1, total: 3 }, strategy: true } })
    const link = screen.getByRole('link', { name: /Learning: Schreiben/ })
    expect(link).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing')
    expect(link).toHaveTextContent('1 of 3 studied')
    expect(within(link).getByText('Schreiben')).toHaveAttribute('lang', 'de')
    fireEvent.click(screen.getByRole('radio', { name: 'Sprechen' }))
    expect(screen.queryByRole('link', { name: /Learning: Schreiben/ })).toBeNull()
  })

  test('has the short link, without a count, where Schreiben has only the strategy page', () => {
    show({ study: { letters: { studied: 0, total: 0 }, strategy: true } })
    expect(screen.getByRole('link', { name: /Learning: Schreiben/ })).not.toHaveTextContent('studied')
  })

  test('has no short link where Learning lists no Schreiben', () => {
    show({ study: { letters: { studied: 0, total: 0 }, strategy: false } })
    expect(screen.queryByRole('link', { name: /Learning: Schreiben/ })).toBeNull()
  })
})

describe('the answer sheet on Practise in the new design (#256)', () => {
  const openSheet = { handedIn: false, id: 12, parts: ['lesen-1' as const], test: { address: 'Musterbuch', id: 6, name: 'Test 4', prepared: false, source: 'book' as const, videoId: null } }

  test('is one entry below the areas, with the open sheets, and gone where another kind of area is chosen', () => {
    show({ sheets: [openSheet] })
    const entry = () => screen.queryByRole('region', { name: 'Answer sheet' })
    expect(within(entry()!).getByRole('link', { name: /Open the answer sheet/ })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets')
    expect(within(entry()!).getByRole('link', { name: /Go on: Test 4/ })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/12')
    const group = screen.getByRole('radiogroup', { name: 'Show' })
    fireEvent.click(within(group).getByRole('radio', { name: 'Sprechen' }))
    expect(entry()).toBeNull()
    fireEvent.click(within(group).getByRole('radio', { name: 'Hören' }))
    expect(entry()).not.toBeNull()
  })

  test('says Schreiben of an open sheet that has it (#260)', () => {
    show({ sheets: [{ ...openSheet, letter: true, parts: [] }] })
    expect(within(screen.getByRole('region', { name: 'Answer sheet' })).getByText('Schreiben')).toBeInTheDocument()
  })
})
