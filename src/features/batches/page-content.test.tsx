import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { render, screen, within } from '@/test/render'
import { BatchListPageContent } from './list-page-content'
import { BatchPageContent } from './batch-page-content'
import type { BatchListPageViewModel, BatchPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider initialMode="en">{ui}</SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

const list: BatchListPageViewModel = {
  batches: [
    {
      batch: 1,
      cefrLevelsReached: [],
      coverage: { spoken: 61.7291, written: 43.254 },
      gain: { spoken: 61.7291, written: 43.254 },
      words: 100,
    },
    {
      batch: 15,
      cefrLevelsReached: ['A1'],
      coverage: { spoken: 84.1, written: 63.2 },
      gain: { spoken: 0.6, written: 0.7 },
      words: 100,
    },
  ],
  milestones: [
    { batch: 15, batchListed: true, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 },
    { batch: 20, batchListed: false, cefrLevel: 'A2', learntWords: 1234, ratedWords: 2405, share: 0.5131 },
  ],
}

describe('BatchListPageContent', () => {
  test('links to the graded-input page (#34)', () => {
    renderWithIntl(<BatchListPageContent page={list} />)

    expect(screen.getByRole('link', { name: /Graded input: free news, videos and podcasts by batch/ })).toHaveAttribute(
      'href',
      '/graded-input',
    )
  })

  test('lists each batch with its coverage and links to its page', () => {
    renderWithIntl(<BatchListPageContent page={list} />)

    const row = screen.getByTestId('batch-row-1')
    expect(within(row).getByRole('link', { name: 'Batch 1' })).toHaveAttribute('href', '/batches/1')
    expect(row).toHaveTextContent('61.7%')
    expect(row).toHaveTextContent('43.3%')
  })

  test('shows where each CEFR level is reached, on the milestones and on the batch', () => {
    renderWithIntl(<BatchListPageContent page={list} />)

    const milestones = screen.getByTestId('cefr-milestones')
    expect(within(milestones).getByTestId('cefr-milestone-A1')).toHaveTextContent('A1')
    expect(within(milestones).getByTestId('cefr-milestone-A1')).toHaveTextContent('Reached at batch 15')
    expect(within(milestones).getByTestId('cefr-milestone-A1')).toHaveTextContent('754 of 1,467')
    expect(within(screen.getByTestId('batch-row-15')).getByText('A1')).toBeInTheDocument()
    // A batch outside the list is named, not linked.
    expect(within(screen.getByTestId('cefr-milestone-A2')).queryByRole('link')).toBeNull()
  })
})

const batchPage: BatchPageViewModel = {
  batch: 1,
  cefrLevelsReached: [],
  coverage: { spoken: 61.7291, written: 43.254 },
  gain: { spoken: 61.7291, written: 43.254 },
  hiddenWords: 0,
  next: 2,
  previous: null,
  wordCount: 100,
  words: [
    {
      article: null,
      cefrEstimated: false,
      cefrLevel: 'A1',
      headword: 'der / die / das',
      rank: 1,
      slug: 'der-die-das',
      support: { bangla: null, english: 'the' },
      wordType: 'article-determiner',
    },
    {
      article: 'der',
      cefrEstimated: false,
      cefrLevel: 'A1',
      headword: 'Mann',
      rank: 81,
      slug: 'der-mann',
      support: { bangla: null, english: 'man' },
      wordType: 'noun',
    },
  ],
}

describe('BatchPageContent', () => {
  test("links to the batch's reading page (#34)", () => {
    renderWithIntl(<BatchPageContent page={batchPage} />)

    expect(screen.getByRole('link', { name: /Read and listen: sentences for batch 1/ })).toHaveAttribute(
      'href',
      '/batches/1/reading',
    )
  })

  test('says how many words the learning options hide, and where to change that', () => {
    renderWithIntl(<BatchPageContent page={{ ...batchPage, hiddenWords: 2 }} />)

    const note = screen.getByTestId('batch-hidden-words')
    expect(note).toHaveTextContent('2 vulgar or offensive words are hidden by your learning options.')
    expect(within(note).getByRole('link', { name: 'Change learning options' })).toHaveAttribute(
      'href',
      '/settings',
    )
  })

  test('with nothing hidden, shows the plain view without a note', () => {
    renderWithIntl(<BatchPageContent page={batchPage} />)

    expect(screen.queryByTestId('batch-hidden-words')).toBeNull()
  })

  test("lists the batch's words in rank order, each linking to its word page", () => {
    renderWithIntl(<BatchPageContent page={batchPage} />)

    const items = within(screen.getByTestId('batch-words')).getAllByRole('listitem')
    expect(items.map((item) => item.getAttribute('data-rank'))).toEqual(['1', '81'])
    expect(within(items[1]).getByRole('link')).toHaveAttribute('href', '/words/der-mann')
    expect(items[1]).toHaveTextContent('der')
    expect(items[1]).toHaveTextContent('man')
  })

  test('shows the coverage after the batch and what it adds', () => {
    renderWithIntl(<BatchPageContent page={batchPage} />)

    const figures = screen.getByTestId('batch-coverage')
    expect(figures).toHaveTextContent('61.7%')
    expect(figures).toHaveTextContent('+61.73%')
    expect(screen.getByRole('link', { name: /Batch 2/ })).toHaveAttribute('href', '/batches/2')
  })
})

describe('batch progress', () => {
  test("shows a learner's progress through each batch and marks their current batch", () => {
    renderWithIntl(
      <BatchListPageContent
        page={list}
        progress={{
          batches: [
            { batch: 1, inVocabulary: 100, total: 100 },
            { batch: 15, inVocabulary: 64, total: 100 },
          ],
          currentBatch: 15,
        }}
      />,
    )

    expect(within(screen.getByTestId('batch-row-1')).getByTestId('batch-progress')).toHaveTextContent(
      '100/100',
    )
    const current = screen.getByTestId('batch-row-15')
    expect(within(current).getByTestId('batch-progress')).toHaveTextContent('64/100')
    expect(within(current).getByText('Current batch')).toBeInTheDocument()
    expect(within(screen.getByTestId('batch-row-1')).queryByText('Current batch')).toBeNull()
  })

  test('a visitor sees nothing extra on the list', () => {
    renderWithIntl(<BatchListPageContent page={list} />)

    expect(screen.queryByTestId('batch-progress')).toBeNull()
    expect(screen.queryByText('Your progress')).toBeNull()
  })

  test("shows a learner's progress on the batch page; a visitor sees nothing extra", () => {
    const { unmount } = renderWithIntl(
      <BatchPageContent page={batchPage} progress={{ batch: 1, inVocabulary: 64, total: 100 }} />,
    )

    expect(screen.getByTestId('batch-progress')).toHaveTextContent('64/100 words in your vocabulary')
    unmount()

    renderWithIntl(<BatchPageContent page={batchPage} />)
    expect(screen.queryByTestId('batch-progress')).toBeNull()
  })
})
