import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { TopicPageContent } from './topic-page-content'
import type { ExamWordsOverview, TopicWord } from './types'
import { WordsPageContent } from './words-page-content'

vi.mock('./actions', () => ({ setExamPath: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const overview: ExamWordsOverview = {
  known: 3,
  learnt: 5,
  topics: [
    { known: 1, learnt: 2, topic: 'wohnen', total: 40 },
    { known: 0, learnt: 0, topic: 'other', total: 7 },
  ],
  total: 47,
}

const inLocale = (locale: 'bn' | 'en', children: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )

describe('the Words page of the exam area (#145)', () => {
  test('lists the exam topics with what is learnt and the known words, each leading to its words', () => {
    inLocale('en', <WordsPageContent examPath={false} overview={overview} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible()
    expect(screen.getByText('Learnt 5 of 47 words, 3 of them known words')).toBeVisible()
    const topics = within(screen.getByRole('region', { name: 'Exam topics' }))
    const wohnen = topics.getByRole('link', { name: /Wohnen/ })
    expect(wohnen).toHaveAttribute('href', '/exams/dtz-b1/words/wohnen')
    expect(wohnen).toHaveTextContent('Learnt 2 of 40')
    expect(wohnen).toHaveTextContent('1 known word')
    expect(within(wohnen).getByText('Wohnen')).toHaveAttribute('lang', 'de')
    expect(topics.getByRole('link', { name: /Other topics/ })).toHaveAttribute('href', '/exams/dtz-b1/words/other')
  })

  test('the review is one tap away, and the quick check starts from the start of the exam path', () => {
    inLocale('en', <WordsPageContent examPath={false} overview={overview} />)

    expect(screen.getByRole('link', { name: 'Review your words' })).toHaveAttribute('href', '/review')
    expect(screen.getByRole('link', { name: 'Quick check from the start' })).toHaveAttribute('href', '/exams/dtz-b1/words/check')
  })

  test('holds the setting of the exam path, off unless chosen', () => {
    inLocale('en', <WordsPageContent examPath={true} overview={overview} />)
    expect(screen.getByRole('checkbox', { name: 'Learn new words from the exam word list' })).toBeChecked()
  })

  test('without an exam word list says so, and offers no setting', () => {
    inLocale('en', <WordsPageContent examPath={false} overview={null} />)

    expect(screen.getByText('There is no exam word list yet. New words come from the batch path, as before.')).toBeVisible()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('link', { name: 'Review your words' })).toBeVisible()
  })

  test('speaks Bangla, the exam topics stay German', () => {
    inLocale('bn', <WordsPageContent examPath={false} overview={overview} />)
    expect(screen.getByRole('heading', { level: 1, name: 'শব্দ' })).toBeVisible()
    expect(screen.getByRole('link', { name: /Wohnen/ })).toHaveTextContent('৪০টির মধ্যে ২টি শেখা হয়েছে')
  })
})

describe('a topic page (#145)', () => {
  const words: TopicWord[] = [
    { bangla: 'বাংলা অর্থ', english: 'to live', headword: 'wohnen', id: 2, slug: 'wohnen', stage: 'known' },
    { bangla: null, english: 'rent', headword: 'die Miete', id: 6, slug: 'die-miete', stage: 'learning' },
    { bangla: null, english: null, headword: 'der Sperrmüll', id: 8, slug: 'der-sperrmuell', stage: 'new' },
  ]

  test('lists its words with their meaning and learning stage, and a quick check of the topic', () => {
    inLocale('en', <TopicPageContent topic="wohnen" words={words} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Wohnen' })).toHaveAttribute('lang', 'de')
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'wohnento liveKnown word',
      'die MieterentLearning',
      'der SperrmüllNo meaning yetNew',
    ])
    expect(within(items[1]).getByRole('link', { name: 'die Miete' })).toHaveAttribute('href', '/words/die-miete')
    expect(within(items[1]).getByText('die Miete')).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('link', { name: 'Quick check of this topic' })).toHaveAttribute('href', '/exams/dtz-b1/words/check?from=wohnen')
    expect(screen.getByRole('link', { name: 'All exam topics' })).toHaveAttribute('href', '/exams/dtz-b1/words')
  })

  test('shows the Bangla meaning where Vashabid has one, the English one otherwise', () => {
    inLocale('bn', <TopicPageContent topic="wohnen" words={words} />)
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('বাংলা অর্থ')
    expect(items[1]).toHaveTextContent('rent')
    expect(within(items[1]).getByText('rent')).toHaveAttribute('lang', 'en')
  })

  test('"Other topics" and a topic without words', () => {
    inLocale('en', <TopicPageContent topic="other" words={[]} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Other topics' })).toBeVisible()
    expect(screen.getByText('This topic has no words on the list.')).toBeVisible()
  })
})
