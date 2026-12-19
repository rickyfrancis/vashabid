import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { PractiseScreen } from './practise-screen'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exam/practise',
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

  test('counts each reading part and links to the first task never done', () => {
    show()
    const part1 = screen.getByRole('link', { name: /Lesen Teil 1/ })
    expect(part1).toHaveAttribute('href', '/exam/practise/reading/2')
    expect(within(rowOf(part1)).getByText('1 of 2 done')).toBeDefined()
    const part2 = screen.getByRole('link', { name: /Lesen Teil 2/ })
    expect(part2).toHaveAttribute('href', '/exam/practise/reading/3')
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
    show({ reading: { ...base.reading, open: [{ attempt: 7, part: 'lesen-2' }] } })
    expect(screen.getByRole('link', { name: /Unfinished.*Lesen Teil 2/ })).toHaveAttribute(
      'href',
      '/exam/practise/reading/attempt/7',
    )
  })

  test('links to the mock exam', () => {
    const { unmount } = show({ mock: 12 })
    expect(screen.getByRole('link', { name: 'Go on with the mock exam' })).toHaveAttribute('href', '/exam/mock/12')
    unmount()
    show({ mock: null })
    expect(screen.getByRole('link', { name: 'To the mock exams' })).toHaveAttribute('href', '/exam/mock')
  })
})
