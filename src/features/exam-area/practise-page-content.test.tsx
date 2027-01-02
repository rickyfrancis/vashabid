import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { PractisePageContent } from './practise-page-content'
import type { ItemTaskOverview } from './item-tasks/service'
import type { PractisedSpeakingTask } from './speaking/order'
import type { ListedWritingTask } from './writing/types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a data-router-link="" href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const noReading: ItemTaskOverview = { again: [], doneToday: [], firstTry: {}, open: [], tasks: [] }
const show = (tasks: PractisedSpeakingTask[], locale: 'bn' | 'en' = 'en', letters: ListedWritingTask[] = [], reading = noReading, listening = noReading) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <PractisePageContent letters={letters} listening={listening} reading={reading} tasks={tasks} />
    </NextIntlClientProvider>,
  )

describe('the page Practise (#136)', () => {
  test('offers a task of each part, the first of the list, and all others', () => {
    show([
      { id: 5, part: 'sprechen-1', timesDone: 0, topic: 'person' },
      { id: 6, part: 'sprechen-2', timesDone: 0, topic: 'einkaufen' },
      { id: 4, part: 'sprechen-2', timesDone: 2, topic: 'arbeit' },
    ])

    expect(screen.getByRole('link', { name: 'Start: Sprechen Teil 1' })).toHaveAttribute('href', '/exams/dtz-b1/practise/speaking/5')
    const photo = screen.getByRole('region', { name: /Sprechen Teil 2/ })
    expect(within(photo).getByRole('link', { name: 'Start: Sprechen Teil 2' })).toHaveAttribute('href', '/exams/dtz-b1/practise/speaking/6')
    expect(within(photo).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['EinkaufenNot done yet', 'ArbeitDone on 2 days'])
    expect(within(screen.getByRole('region', { name: /Sprechen Teil 3/ })).getByText('There is no task for this part yet.')).toBeVisible()
  })

  test('offers the letter to go on with, and all others with what became of them (#140)', () => {
    show([], 'en', [
      { id: 8, isRetired: false, points: null, pointsBy: null, status: 'open', topic: 'wohnen' },
      { id: 7, isRetired: false, points: null, pointsBy: null, status: 'new', topic: 'arbeit' },
      { id: 9, isRetired: false, points: 16, pointsBy: 'ai', status: 'done', topic: 'kinder' },
      { id: 10, isRetired: false, points: 12, pointsBy: 'person', status: 'done', topic: 'freizeit' },
    ])

    const letters = screen.getByRole('region', { name: /^Schreiben/ })
    expect(within(letters).getByRole('link', { name: 'Go on: Schreiben' })).toHaveAttribute('href', '/exams/dtz-b1/practise/writing/8')
    expect(within(letters).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'WohnenBegun',
      'ArbeitNot done yet',
      'Betreuung und Ausbildung der KinderDone · 16 of 20 points',
      // A person's points count where they exist (#157).
      'FreizeitDone · 12 of 20 points from a person',
    ])
  })

  test('the row of a letter task shows where the idea for its topic came from (#282)', () => {
    show([], 'en', [{ id: 8, isRetired: false, points: null, pointsBy: null, status: 'new', topic: 'wohnen', topicIdea: 'Beispiel-Verlag' }])
    expect(within(screen.getByRole('region', { name: /^Schreiben/ })).getByRole('listitem')).toHaveTextContent('Topic idea: Beispiel-Verlag')
  })

  test('offers no task again that is given no more, but its letter can be read (#140)', () => {
    show([], 'en', [{ id: 8, isRetired: true, points: 12, pointsBy: 'ai', status: 'done', topic: 'wohnen' }])
    const letters = screen.getByRole('region', { name: /^Schreiben/ })
    expect(within(letters).getAllByRole('link').map((link) => link.textContent)).toEqual(['WohnenDone · 12 of 20 points'])
  })

  test('without a letter task it says so (#140)', () => {
    show([])
    expect(screen.getByText(/^There are no letter tasks here yet/)).toBeVisible()
  })

  test.each([
    ['en', /^There are no speaking tasks here yet/],
    ['bn', /^এখানে এখনো কথা বলার কোনো টাস্ক নেই/],
  ] as const)('without any task it says so, and the official practice exams are still there (%s)', (locale, message) => {
    show([], locale)

    expect(screen.getByText(message)).toBeVisible()
    const official = screen.getByRole('link', { name: /g\.a\.s\.t|official|অফিসিয়াল/i })
    expect(official.getAttribute('href')).toMatch(/^https:\/\/www\.gast\.de\/.+dtz/)
    expect(official).toHaveAttribute('target', '_blank')
    expect(official.getAttribute('rel')).toContain('noopener')
  })

  test('offers the five parts of reading: a task not done yet first, and any other to choose (#139)', () => {
    show([], 'en', [], {
      ...noReading,
      tasks: [
        { id: 21, part: 'lesen-2', timesDone: 0, topic: 'freizeit' },
        { id: 20, part: 'lesen-2', timesDone: 1, topic: 'wohnen' },
        { id: 23, part: 'lesen-5', timesDone: 1, topic: 'arbeit' },
      ],
    })
    expect(screen.getAllByRole('region', { name: /Lesen Teil/ })).toHaveLength(5)
    expect(screen.getByRole('link', { name: 'Start: Lesen Teil 2' })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/21')
    const ads = screen.getByRole('region', { name: /Lesen Teil 2/ })
    expect(within(ads).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['FreizeitNot done yet', 'WohnenDone on 1 day'])
    expect(within(screen.getByRole('region', { name: /Lesen Teil 4/ })).getByText('There is no task for this part yet.')).toBeVisible()
  })

  test('a reading task that is begun is the first thing to go on with', () => {
    show([], 'en', [], { ...noReading, open: [{ answered: 0, attempt: 77, part: 'lesen-4', total: 3 }], tasks: [{ id: 21, part: 'lesen-4', timesDone: 0, topic: 'medien' }] })
    expect(screen.getByRole('link', { name: 'Go on: Lesen Teil 4' })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/attempt/77')
  })

  test('what was wrong and is due has a list of its own', () => {
    const task = { id: 21, part: 'lesen-4', topic: 'medien' } as const
    show([], 'en', [], { ...noReading, again: [{ ...task, items: 2 }], tasks: [{ ...task, timesDone: 1 }] })
    const again = screen.getByRole('list', { name: 'Do again what was wrong' })
    expect(within(again).getByRole('link', { name: /Lesen Teil 4/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/21')
    expect(within(again).getByText('2 questions')).toBeVisible()
  })

  test.each([
    ['en', /^There are no reading tasks here yet/],
    ['bn', /^এখানে এখনো পড়ার কোনো টাস্ক নেই/],
  ] as const)('without any reading task it says so (%s)', (locale, message) => {
    show([], locale)
    expect(screen.getByText(message)).toBeVisible()
    expect(screen.queryByRole('region', { name: /Lesen Teil/ })).toBeNull()
  })

  test('offers the four parts of listening, begun ones and what is due again (#146)', () => {
    const task = { id: 31, part: 'hoeren-3', topic: 'arbeit' } as const
    show([], 'en', [], noReading, {
      ...noReading,
      again: [{ ...task, items: 1 }],
      open: [{ answered: 0, attempt: 78, part: 'hoeren-1', total: 2 }],
      tasks: [{ ...task, timesDone: 1 }, { id: 32, part: 'hoeren-1', timesDone: 0, topic: 'wohnen' }],
    })
    const listening = screen.getByRole('region', { name: 'Listening (Hören)' })
    expect(within(listening).getAllByRole('region', { name: /Hören Teil/ })).toHaveLength(4)
    expect(within(listening).getByRole('link', { name: 'Start: Hören Teil 1' })).toHaveAttribute('href', '/exams/dtz-b1/practise/listening/32')
    expect(within(listening).getByRole('link', { name: 'Go on: Hören Teil 1' })).toHaveAttribute('href', '/exams/dtz-b1/practise/listening/attempt/78')
    expect(within(within(listening).getByRole('list', { name: 'Do again what was wrong' })).getByRole('link', { name: /Hören Teil 3/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/listening/31')
    expect(screen.queryByRole('region', { name: /Lesen Teil/ })).toBeNull()
    expect(within(listening).getByRole('link', { name: 'Dictation (Hören Teil 1 and 2)' })).toHaveAttribute('href', '/exams/dtz-b1/practise/dictation')
  })

  test.each([
    ['en', /^There are no listening tasks here yet/],
    ['bn', /^এখানে এখনো কোনো শোনার টাস্ক নেই/],
  ] as const)('without a listening task with its recording it says so (%s)', (locale, message) => {
    show([], locale)
    expect(screen.getByText(message)).toBeVisible()
    expect(screen.queryByRole('region', { name: /Hören Teil/ })).toBeNull()
  })

  test.each([
    ['en', 'Go to the recordings'],
    ['bn', 'রেকর্ডিং করতে যান'],
  ] as const)('the voice samples open as a page of their own, or the browser would not give them the microphone (%s)', (locale, name) => {
    show([], locale)
    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('href', `/${locale}/exams/dtz-b1/voice-samples`)
    expect(link).not.toHaveAttribute('data-router-link')
  })
})

describe('mock exams on the page Practise (#151)', () => {
  const at = (mock: null | number, locale: 'bn' | 'en' = 'en') =>
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
        <PractisePageContent letters={[]} listening={noReading} mock={mock} reading={noReading} tasks={[]} />
      </NextIntlClientProvider>,
    )

  test('lead to the list, or on with the one that is open', () => {
    const { unmount } = at(null)
    expect(screen.getByRole('link', { name: 'To the mock exams' })).toHaveAttribute('href', expect.stringMatching(/\/exams\/dtz-b1\/mock$/))
    unmount()
    at(5, 'bn')
    expect(screen.getByRole('link', { name: 'মক পরীক্ষা চালিয়ে যান' })).toHaveAttribute('href', expect.stringMatching(/\/exams\/dtz-b1\/mock\/5$/))
  })
})

describe('the way to Learning (#206), in the older page', () => {
  test('is a switch at the top and a short link under Schreiben', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <PractisePageContent letters={[]} listening={noReading} reading={noReading} study={{ letters: { studied: 2, total: 5 }, strategy: true }} tasks={[]} />
      </NextIntlClientProvider>,
    )
    const nav = screen.getByRole('navigation', { name: 'Practise or Learning' })
    expect(within(nav).getByRole('link', { name: 'Practise' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Practise' })).toHaveAttribute('href', '/exams/dtz-b1/practise')
    expect(within(nav).getByRole('link', { name: 'Learning' })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning')
    expect(within(nav).getByRole('link', { name: 'Learning' })).not.toHaveAttribute('aria-current')
    const link = screen.getByRole('link', { name: /Learning: Schreiben/ })
    expect(link).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing')
    expect(link).toHaveTextContent('2 of 5 studied')
    expect(within(link).getByText('Schreiben')).toHaveAttribute('lang', 'de')
  })

  test('has the short link, without a count, where Schreiben has only the strategy page', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <PractisePageContent letters={[]} listening={noReading} reading={noReading} study={{ letters: { studied: 0, total: 0 }, strategy: true }} tasks={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('link', { name: /Learning: Schreiben/ })).not.toHaveTextContent('studied')
  })
})

describe('the answer sheet on Practise (#256)', () => {
  const openSheet = { handedIn: false, id: 12, parts: ['lesen-1' as const], test: { address: 'Musterbuch', id: 6, name: 'Test 4', prepared: false, source: 'book' as const, videoId: null } }

  test('has one card that leads to it, with the open sheets to go on with', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <PractisePageContent letters={[]} listening={noReading} reading={noReading} sheets={[openSheet]} tasks={[]} />
      </NextIntlClientProvider>,
    )
    const card = screen.getByRole('region', { name: 'Answer sheet' })
    expect(within(card).getByRole('link', { name: 'Open the answer sheet' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets')
    expect(within(card).getByRole('link', { name: 'Go on: Test 4' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/12')
  })
})
