import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import type { SupportMode } from '@/features/i18n/support-mode'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { render, screen, within } from '@/test/render'
import { GrammarBrowsePageContent } from './browse-page-content'
import type { GrammarBrowsePageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const populated: GrammarBrowsePageViewModel = {
  count: 13,
  filters: { level: 'A2', topic: 'grammatik' },
  options: {
    levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    topics: [
      { name: 'Grammatik', slug: 'grammatik' },
      { name: 'Alltag', slug: 'alltag' },
    ],
  },
  topics: [
    {
      category: 'Verbs: present',
      cefrLevel: 'A1',
      englishTitle: 'Modal verbs',
      mark: null,
      name: 'Modalverben im Präsens',
      order: 19,
      prerequisites: [
        { cefrLevel: 'A1', englishTitle: 'The verb in second position', slug: 'verb-second' },
      ],
      slug: 'modal-verbs',
      support: { bangla: 'মোডাল ক্রিয়া।', english: 'Modal verbs send the infinitive to the end.' },
      topics: [{ name: 'Grammatik', slug: 'grammatik' }],
    },
    {
      category: 'Nouns and articles',
      cefrLevel: 'A1',
      englishTitle: 'Noun gender: der, die, das',
      mark: null,
      name: 'Genus der Substantive',
      order: 1,
      prerequisites: [],
      slug: 'noun-gender',
      support: { bangla: null, english: 'Every German noun is masculine, feminine or neuter.' },
      topics: [],
    },
  ],
}

const empty: GrammarBrowsePageViewModel = {
  ...populated,
  count: 0,
  topics: [],
}

function renderBrowse(
  browse: GrammarBrowsePageViewModel,
  supportMode: SupportMode = 'en',
) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider initialMode={supportMode}>
        <GrammarBrowsePageContent browse={browse} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

describe('GrammarBrowsePageContent', () => {
  test('renders one card per topic with its titles, learning order, level and link', () => {
    renderBrowse(populated)

    const card = screen.getByTestId('browse-grammar-modal-verbs')

    expect(within(card).getByRole('link', { name: 'Modal verbs' })).toHaveAttribute(
      'href',
      '/grammar/modal-verbs',
    )
    expect(within(card).getByText('Modalverben im Präsens')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('Topic 19')).toBeInTheDocument()
    expect(within(card).getByText('A1')).toBeInTheDocument()
    expect(within(card).getByText('Verbs: present')).toBeInTheDocument()
    expect(within(card).getByText('Grammatik')).toBeInTheDocument()
  })

  test('names the prerequisites of a topic, and says when it builds on nothing', () => {
    renderBrowse(populated)

    expect(
      within(screen.getByTestId('browse-grammar-modal-verbs')).getByLabelText('Builds on'),
    ).toHaveTextContent('The verb in second position (A1)')
    expect(
      within(screen.getByTestId('browse-grammar-noun-gender')).getByText('A starting point: builds on no other topic'),
    ).toBeInTheDocument()
  })

  test('keeps the learning order it is given', () => {
    renderBrowse(populated)

    expect(
      screen.getAllByTestId(/^browse-grammar-/).map((card) => card.getAttribute('data-testid')),
    ).toEqual(['browse-grammar-modal-verbs', 'browse-grammar-noun-gender'])
  })

  test('reports the total and preselects active filters, with no pages', () => {
    renderBrowse(populated)

    expect(screen.getByText('13 topics in learning order')).toBeInTheDocument()
    expect(screen.getByLabelText('CEFR level')).toHaveValue('A2')
    expect(screen.getByLabelText('Learning topic')).toHaveValue('grammatik')
    expect(screen.queryByRole('link', { name: 'Next' })).not.toBeInTheDocument()
  })

  test('shows the summary in English support mode, and approved Bangla in combined mode', () => {
    renderBrowse(populated, 'en')
    const card = screen.getByTestId('browse-grammar-modal-verbs')
    expect(within(card).getByText('Modal verbs send the infinitive to the end.')).toBeInTheDocument()
    expect(within(card).queryByText('মোডাল ক্রিয়া।')).not.toBeInTheDocument()
  })

  test('shows both languages side by side in combined mode', () => {
    renderBrowse(populated, 'both')
    const card = screen.getByTestId('browse-grammar-modal-verbs')

    expect(within(card).getByText('Modal verbs send the infinitive to the end.')).toBeInTheDocument()
    expect(within(card).getByText('মোডাল ক্রিয়া।')).toBeInTheDocument()
  })

  test('falls back to English with a notice when Bangla is unavailable', () => {
    renderBrowse(populated, 'bn')
    const card = screen.getByTestId('browse-grammar-noun-gender')

    expect(within(card).getByText('Every German noun is masculine, feminine or neuter.')).toBeInTheDocument()
    expect(within(card).getByRole('note')).toHaveTextContent('Bangla is still under review')
  })

  test('labels a topic with no tags instead of leaving a gap', () => {
    renderBrowse(populated)

    expect(
      within(screen.getByTestId('browse-grammar-noun-gender')).getByText('No topic assigned'),
    ).toBeInTheDocument()
  })

  test('marks each topic ready, not yet or done with the grammar path on, in words as well as colour', () => {
    renderBrowse({
      ...populated,
      topics: [
        { ...populated.topics[0], mark: 'ready' },
        { ...populated.topics[1], mark: 'done' },
        { ...populated.topics[1], mark: 'not-yet', slug: 'articles' },
      ],
    })

    expect(within(screen.getByTestId('browse-grammar-modal-verbs')).getByTestId('grammar-mark')).toHaveTextContent('Ready')
    expect(within(screen.getByTestId('browse-grammar-noun-gender')).getByTestId('grammar-mark')).toHaveTextContent('Done')
    expect(within(screen.getByTestId('browse-grammar-articles')).getByTestId('grammar-mark')).toHaveTextContent('Not yet')
    expect(screen.getByText(/Every topic stays open/)).toBeInTheDocument()
  })

  test('shows no marks in the plain view', () => {
    renderBrowse(populated)

    expect(screen.queryByTestId('grammar-mark')).not.toBeInTheDocument()
    expect(screen.queryByText(/Every topic stays open/)).not.toBeInTheDocument()
  })

  test('offers a way back to the full list when nothing matches', () => {
    renderBrowse(empty)

    expect(screen.getByRole('heading', { name: 'No topics match this workbook' })).toBeInTheDocument()
    expect(screen.queryByTestId('grammar-browse-grid')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Clear filters' })[0]).toHaveAttribute('href', '/grammar')
  })
})
