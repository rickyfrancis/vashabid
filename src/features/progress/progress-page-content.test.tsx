import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { ProgressPageContent } from './progress-page-content'
import { lastDays, reviewsPerDay } from './review-days'
import type { ProgressView } from './service'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const NOW = new Date('2026-12-11T10:00:00.000Z')

const coverage = { learnt: { spoken: 7.5, written: 6.5 }, seen: { spoken: 8, written: 6.75 } }

const view: ProgressView = {
  batches: [
    { batch: 1, inVocabulary: 4, learnt: 3, total: 10 },
    { batch: 2, inVocabulary: 1, learnt: 0, total: 10 },
  ],
  cefrLevels: [
    { inVocabulary: 4, level: 'A1', total: 5 },
    { inVocabulary: 1, level: 'A2', total: 2 },
  ],
  comprehensible: { examples: 2, reading: 1 },
  coverage,
  coverageHistory: {
    days: [
      { coverage: null, day: '2026-12-09' },
      { coverage: { ...coverage, seen: { spoken: 5, written: 4 } }, day: '2026-12-10' },
      { coverage, day: '2026-12-11' },
    ],
    snapshots: [
      { coverage, day: '2026-12-11', vocabulary: { known: 2, learning: 2, learnt: 1 } },
      {
        coverage: { ...coverage, seen: { spoken: 5, written: 4 } },
        day: '2026-12-10',
        vocabulary: { known: 2, learning: 1, learnt: 0 },
      },
    ],
  },
  grammar: { done: 1, ready: 1, topics: 2 },
  reviews: {
    days: reviewsPerDay(
      [
        { day: '2026-12-09', reviews: 4 },
        { day: '2026-12-10', reviews: 10 },
        { day: '2026-12-11', reviews: 2 },
      ],
      NOW,
    ),
    streak: 3,
    total: 16,
  },
  shadowing: {
    days: lastDays(NOW, 30).map((day) => ({ day, sentences: day === '2026-12-11' ? 3 : 0 })),
    total: 3,
  },
  today: '2026-12-11',
  vocabulary: { known: 2, learning: 2, learnt: 1, retired: 1, total: 5 },
}

function renderIn(locale: 'bn' | 'en', progress: null | ProgressView) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages} timeZone="UTC">
      <ProgressPageContent progress={progress} />
    </NextIntlClientProvider>,
  )
}

const section = (name: string) => screen.getByRole('region', { name })

describe('the progress page', () => {
  test('shows the vocabulary by learning stage, retired words said apart', () => {
    renderIn('en', view)

    expect(screen.getByRole('heading', { level: 1, name: 'Your progress' })).toBeInTheDocument()
    const vocabulary = section('Vocabulary')
    expect(within(vocabulary).getByTestId('progress-words-total')).toHaveTextContent('5')
    expect(within(vocabulary).getByTestId('progress-words-learning')).toHaveTextContent('Learning2')
    expect(within(vocabulary).getByTestId('progress-words-learnt')).toHaveTextContent('Learnt1')
    expect(within(vocabulary).getByTestId('progress-words-known')).toHaveTextContent('Known2')
    expect(within(vocabulary).getByText('1 retired word is not counted.')).toBeInTheDocument()
  })

  test('shows coverage seen and learnt of film and TV German and of the news, and its history as a table', () => {
    renderIn('en', view)

    const coverageSection = section('Coverage')
    const spoken = within(coverageSection).getByTestId('progress-coverage-spoken')
    expect(spoken).toHaveTextContent('Film and TV German')
    expect(spoken).toHaveTextContent('Seen8.0%')
    expect(spoken).toHaveTextContent('Learnt7.5%')
    const written = within(coverageSection).getByTestId('progress-coverage-written')
    expect(written).toHaveTextContent('The news')
    expect(written).toHaveTextContent('Seen6.8%')
    expect(written).toHaveTextContent('Learnt6.5%')

    const table = within(coverageSection).getByRole('table', { name: 'Coverage history' })
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('Dec 11, 2026')
    expect(rows[1]).toHaveTextContent('8.0%')
    expect(rows[2]).toHaveTextContent('Dec 10, 2026')
    expect(rows[2]).toHaveTextContent('5.0%')
  })

  test('says coverage tracking is off, with a link to the learning options, instead of coverage', () => {
    renderIn('en', { ...view, coverage: null, coverageHistory: null })

    const coverageSection = section('Coverage')
    expect(within(coverageSection).queryByTestId('progress-coverage-spoken')).not.toBeInTheDocument()
    expect(within(coverageSection).getByRole('link', { name: 'Learning options' })).toHaveAttribute('href', '/settings')
  })

  test('shows reviews per day for the last 30 days and the streak', () => {
    renderIn('en', view)

    const reviews = section('Reviews')
    expect(within(reviews).getByTestId('progress-streak')).toHaveTextContent('3-day streak')
    expect(within(reviews).getByTestId('progress-reviews-total')).toHaveTextContent('16 reviews in the last 30 days')
    const table = within(reviews).getByRole('table', { name: 'Reviews per day' })
    expect(within(table).getAllByRole('row')).toHaveLength(31)
    expect(within(table).getAllByRole('row')[30]).toHaveTextContent('Dec 11, 2026')
    expect(within(table).getAllByRole('row')[30]).toHaveTextContent('2')
    expect(within(reviews).getByText(/UTC/)).toBeInTheDocument()
  })

  test('shows sentences shadowed per day as a figure of their own (#87)', () => {
    const { unmount } = renderIn('en', view)

    const shadowing = section('Shadowing')
    expect(within(shadowing).getByTestId('progress-shadowing-total')).toHaveTextContent('3 sentences in the last 30 days')
    const rows = within(within(shadowing).getByRole('table', { name: 'Sentences shadowed per day' })).getAllByRole('row')
    expect(rows).toHaveLength(31)
    expect(rows[30]).toHaveTextContent('Dec 11, 20263')
    expect(within(shadowing).getByRole('link', { name: 'Start shadowing' })).toHaveAttribute('href', '/en/shadowing')
    unmount()

    renderIn('bn', view)
    expect(within(section('শ্যাডোয়িং')).getByTestId('progress-shadowing-total')).toHaveTextContent('গত ৩০ দিনে ৩টি বাক্য')
  })

  test('shows progress per batch, with a link to each batch', () => {
    renderIn('en', view)

    const table = within(section('Batches')).getByRole('table')
    const [, first, second] = within(table).getAllByRole('row')
    expect(within(first).getByRole('link', { name: 'Batch 1' })).toHaveAttribute('href', '/batches/1')
    expect(first).toHaveTextContent('4/10')
    expect(first).toHaveTextContent('3')
    expect(second).toHaveTextContent('1/10')
  })

  test('shows the share of each CEFR level’s words in the vocabulary', () => {
    renderIn('en', view)

    const table = within(section('CEFR levels')).getByRole('table')
    const [, a1, a2] = within(table).getAllByRole('row')
    expect(a1).toHaveTextContent('A1')
    expect(a1).toHaveTextContent('4/5')
    expect(a1).toHaveTextContent('80%')
    expect(a2).toHaveTextContent('50%')
  })

  test('shows grammar topics ready and done, and the sentences now comprehensible', () => {
    renderIn('en', view)

    expect(section('Grammar')).toHaveTextContent('1 of 2 topics ready')
    expect(section('Grammar')).toHaveTextContent('1 done')
    const sentences = section('Comprehensible sentences')
    expect(within(sentences).getByTestId('progress-comprehensible-examples')).toHaveTextContent('2')
    expect(within(sentences).getByTestId('progress-comprehensible-reading')).toHaveTextContent('1')
  })

  // jsdom cannot measure, so every table's box is the region, as on the server (#242).
  test('puts each table in a box a keyboard can scroll, named by its caption', () => {
    renderIn('en', view)

    for (const name of ['Coverage history', 'Reviews per day', 'Sentences shadowed per day', enMessages.Progress.batchesCaption, enMessages.Progress.cefrCaption]) {
      expect(screen.getByRole('region', { name })).toHaveAttribute('tabindex', '0')
    }
  })

  test('asks a visitor to sign in, with no figures', () => {
    renderIn('en', null)

    expect(screen.getByRole('heading', { level: 1, name: 'Progress needs an account' })).toBeInTheDocument()
    const prompt = screen.getByTestId('progress-signin-prompt')
    expect(within(prompt).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(within(prompt).getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
    expect(screen.queryByRole('region', { name: 'Vocabulary' })).not.toBeInTheDocument()
  })

  test('is in Bangla for a Bangla interface', () => {
    renderIn('bn', view)

    expect(screen.getByRole('heading', { level: 1, name: bnMessages.Progress.title })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: bnMessages.Progress.vocabularyTitle })).toBeInTheDocument()
  })
})
