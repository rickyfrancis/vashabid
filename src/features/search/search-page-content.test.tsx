import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import type { SupportMode } from '@/features/i18n/support-mode'
import {
  SupportModeProvider,
  useSupportMode,
} from '@/features/i18n/support-mode-provider'
import { fireEvent, render, screen, within } from '@/test/render'
import { SearchPageContent } from './search-page-content'
import type { SearchPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const populatedSearch: SearchPageViewModel = {
  pagination: {
    hasNextPage: true,
    hasPrevPage: true,
    page: 2,
    totalDocs: 14,
    totalPages: 3,
  },
  query: 'bread',
  grammar: [],
  scenarios: [],
  state: 'results',
  words: [
    {
      article: 'das',
      cefrEstimated: false,
      cefrLevel: 'A1',
      frequency: { batch: 19, rank: 1839 },
      headword: 'Brot',
      slug: 'das-brot',
      support: { bangla: 'রুটি', english: 'bread' },
      topics: [{ name: 'Essen und Trinken', slug: 'essen-und-trinken' }],
      wordType: 'noun',
    },
  ],
}

function ModeButton({ mode }: { mode: SupportMode }) {
  const { setSupportMode } = useSupportMode()
  return (
    <button onClick={() => setSupportMode(mode)} type="button">
      Set {mode}
    </button>
  )
}

function renderSearch(
  search: SearchPageViewModel,
  initialMode: SupportMode = 'en',
  withModeButton = false,
) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider initialMode={initialMode}>
        <SearchPageContent search={search} />
        {withModeButton ? <ModeButton mode="both" /> : null}
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

describe('SearchPageContent', () => {
  test('renders a localized GET search form with current query state', () => {
    renderSearch(populatedSearch)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Find the German word you need.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('search')).toHaveAttribute('action', '/en/search')
    expect(screen.getByRole('searchbox')).toHaveValue('bread')
    expect(screen.getByRole('button', { name: 'Search' })).toHaveAttribute(
      'type',
      'submit',
    )
  })

  test('offers multilingual examples before the first query', () => {
    renderSearch({
      pagination: {
        hasNextPage: false,
        hasPrevPage: false,
        page: 1,
        totalDocs: 0,
        totalPages: 0,
      },
      query: '',
      grammar: [],
      scenarios: [],
      state: 'idle',
      words: [],
    })

    expect(
      screen.getByRole('heading', {
        name: 'Three languages, one vocabulary index',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /German: der Termin/ })).toHaveAttribute(
      'href',
      '/search?q=der+Termin',
    )
    expect(screen.getByRole('link', { name: /বাংলা: খাওয়া/ })).toHaveAttribute(
      'href',
      expect.stringContaining('%E0%A6'),
    )
  })

  test('renders safe word results and preserves query pagination', () => {
    renderSearch(populatedSearch)

    expect(screen.getByText('14 matching words')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'das Brot' })).toHaveAttribute(
      'href',
      '/words/das-brot',
    )
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/search?q=bread',
    )
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/search?q=bread&page=3',
    )
  })

  test('updates approved result support from the shared preference', () => {
    renderSearch(populatedSearch, 'en', true)

    fireEvent.click(screen.getByRole('button', { name: 'Set both' }))

    expect(screen.getByTestId('search-word-das-brot')).toHaveTextContent('bread')
    expect(screen.getByTestId('search-word-das-brot')).toHaveTextContent('রুটি')
  })

  test('renders a useful no-result state without pagination', () => {
    renderSearch({
      ...populatedSearch,
      pagination: {
        hasNextPage: false,
        hasPrevPage: false,
        page: 1,
        totalDocs: 0,
        totalPages: 0,
      },
      query: 'missing',
      words: [],
    })

    expect(
      screen.getByRole('heading', { name: 'No published words matched' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse all words' })).toHaveAttribute(
      'href',
      '/words',
    )
    expect(
      screen.queryByRole('navigation', { name: 'Search result pages' }),
    ).not.toBeInTheDocument()
  })

  test('lists matching grammar topics as a secondary section', () => {
    renderSearch({
      ...populatedSearch,
      grammar: [
        {
          category: 'Verbs: present',
          cefrLevel: 'A1',
          englishTitle: 'Modal verbs',
          mark: null,
          name: 'Modalverben im Präsens',
          order: 19,
          prerequisites: null,
          slug: 'modal-verbs',
          support: { bangla: null, english: 'Modal verbs.' },
          topics: [],
        },
      ],
    })

    const grid = screen.getByTestId('search-grammar-grid')

    expect(
      within(grid).getByRole('link', { name: 'Modal verbs' }),
    ).toHaveAttribute('href', '/grammar/modal-verbs')
    expect(screen.getByText('1 matching topic')).toBeInTheDocument()
    // Search does not load prerequisites, so the card makes no claim about them.
    expect(within(grid).queryByText(/A starting point/)).not.toBeInTheDocument()
    expect(within(grid).queryByLabelText('Builds on')).not.toBeInTheDocument()
  })

  test('omits the grammar section when nothing matches', () => {
    renderSearch({ ...populatedSearch, grammar: [] })

    expect(screen.queryByTestId('search-grammar-grid')).not.toBeInTheDocument()
  })
})

describe('SearchPageContent scenario results', () => {
  test('renders a capped scenario section alongside word results', () => {
    renderSearch({
      ...populatedSearch,
      scenarios: [
        {
          cefrLevel: 'A1',
          learnerGoal: 'Ich kann ein Getränk höflich bestellen.',
          situationType: 'everyday',
          slug: 'im-cafe-bestellen',
          support: { bangla: null, english: 'Greet, then order politely.' },
          title: 'Im Café bestellen',
          topics: [],
        },
      ],
    })

    expect(screen.getByTestId('search-scenarios-grid')).toBeInTheDocument()
    expect(
      screen.getByTestId('search-scenario-im-cafe-bestellen'),
    ).toBeInTheDocument()
    expect(screen.getByText('1 matching scenario')).toBeInTheDocument()
  })

  test('omits the scenario section when nothing matched', () => {
    renderSearch({ ...populatedSearch, scenarios: [] })

    expect(
      screen.queryByTestId('search-scenarios-grid'),
    ).not.toBeInTheDocument()
  })
})
