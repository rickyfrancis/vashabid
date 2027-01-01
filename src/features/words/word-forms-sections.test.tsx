import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type {
  WordDetailAdjectiveViewModel,
  WordDetailFormsViewModel,
  WordDetailNounViewModel,
} from './forms-view-model'
import { WordFormsSections } from './word-forms-sections'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const frau: WordDetailNounViewModel = {
  allArticles: ['die'],
  article: 'die',
  cases: [
    { grammaticalCase: 'nominative', plural: 'die Frauen', singular: 'die Frau' },
    { grammaticalCase: 'accusative', plural: 'die Frauen', singular: 'die Frau' },
    { grammaticalCase: 'dative', plural: 'den Frauen', singular: 'der Frau' },
    { grammaticalCase: 'genitive', plural: 'der Frauen', singular: 'der Frau' },
  ],
  gender: 'die',
  genderException: false,
  genderRule: null,
  genderTendency: null,
  genitive: 'Frau',
  pluralForm: 'Frauen',
  pluralIssue: null,
  pluralOnly: false,
  pluralPattern: '-(e)n',
  singularOnly: false,
}

const gut: WordDetailAdjectiveViewModel = {
  comparative: 'besser',
  declensions: [
    {
      declension: 'strong',
      rows: [
        {
          forms: { feminine: 'gute', masculine: 'guter', neuter: 'gutes', plural: 'gute' },
          grammaticalCase: 'nominative',
        },
      ],
    },
    {
      declension: 'weak',
      rows: [
        {
          forms: { feminine: 'die gute', masculine: 'der gute', neuter: 'das gute', plural: 'die guten' },
          grammaticalCase: 'nominative',
        },
      ],
    },
  ],
  superlative: 'am besten',
}

const none: WordDetailFormsViewModel = { adjective: null, noun: null, preposition: null }

function renderForms(forms: Partial<WordDetailFormsViewModel>, headword = 'Frau') {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WordFormsSections forms={{ ...none, ...forms }} headword={headword} />
    </NextIntlClientProvider>,
  )
}

describe('WordFormsSections: nouns', () => {
  test('shows all four cases in both numbers with their article', () => {
    renderForms({ noun: frau })

    const table = screen.getByRole('table', { name: 'Cases' })
    const rows = within(table).getAllByRole('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      'CaseSingularPlural',
      'Nominativdie Fraudie Frauen',
      'Akkusativdie Fraudie Frauen',
      'Dativder Frauden Frauen',
      'Genitivder Frauder Frauen',
    ])
    expect(within(table).getByText('den Frauen')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('Genitive').nextSibling).toHaveTextContent('Frau')
    expect(screen.getByText('Gender').nextSibling).toHaveTextContent('Feminine')
    expect(screen.getByText('Plural pattern').nextSibling).toHaveTextContent('-(e)n')
  })

  test('says when no ending rule predicts the gender, and links to the gender rules', () => {
    renderForms({ noun: frau })

    expect(
      screen.getByText('No ending rule predicts the gender of this noun: learn it with its article.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All gender rules' })).toHaveAttribute(
      'href',
      '/gender-rules',
    )
  })

  test('shows the gender rule the ending follows, linked to it, with its reliability', () => {
    renderForms(
      {
        noun: {
          ...frau,
          article: 'das',
          gender: 'das',
          genderRule: { anchor: 'rule-chen', article: 'das', ending: '-chen', reliability: 0.971 },
        },
      },
      'Mädchen',
    )

    const rule = screen.getByTestId('noun-gender-rule')
    expect(rule).toHaveTextContent('Nouns ending in -chen are das (97% of them).')
    expect(within(rule).getByRole('link', { name: '-chen' })).toHaveAttribute(
      'href',
      '/gender-rules#rule-chen',
    )
  })

  test('marks a noun that is an exception to its ending rule', () => {
    renderForms(
      {
        noun: {
          ...frau,
          article: 'der',
          gender: 'der',
          genderException: true,
          genderRule: { anchor: 'rule-ment', article: 'das', ending: '-ment', reliability: 0.954 },
        },
      },
      'Moment',
    )

    expect(screen.getByTestId('noun-gender-rule')).toHaveTextContent(
      'Exception: nouns ending in -ment are usually das, but Moment is der.',
    )
  })

  test.each([
    ['der', 'Lehrer', false, 'A hint, not a rule: 78% of our nouns ending in -er are der.'],
    ['das', 'Zimmer', true, 'Careful: 78% of our nouns ending in -er are der, but Zimmer is das.'],
  ] as const)('says what a weaker ending hints at for %s %s (#280)', (article, headword, exception, text) => {
    renderForms(
      {
        noun: {
          ...frau,
          article,
          gender: article,
          genderTendency: { anchor: 'rule-er', article: 'der', ending: '-er', exception, share: 0.781 },
        },
      },
      headword,
    )

    const note = screen.getByTestId('noun-gender-rule')
    expect(note).toHaveTextContent(text)
    expect(within(note).getByRole('link', { name: '-er' })).toHaveAttribute('href', '/gender-rules#rule-er')
  })

  test('shows every article of the spelling and plural-only or singular-only nouns', () => {
    renderForms({
      noun: { ...frau, allArticles: ['der', 'das'], cases: [], pluralIssue: 'no plural', singularOnly: true },
    })

    expect(screen.getByText('All articles').nextSibling).toHaveTextContent('der / das')
    expect(screen.getByText('Singular only')).toBeInTheDocument()
    expect(screen.getByText('Plural issue').nextSibling).toHaveTextContent('no plural')
    expect(screen.queryByRole('table', { name: 'Cases' })).not.toBeInTheDocument()
  })
})

describe('WordFormsSections: adjectives', () => {
  test('shows comparative, superlative and one table per declension, genders × cases', () => {
    renderForms({ adjective: gut }, 'gut')

    expect(screen.getByText('Comparative').nextSibling).toHaveTextContent('besser')
    expect(screen.getByText('Superlative').nextSibling).toHaveTextContent('am besten')
    const strong = screen.getByRole('table', { name: 'Strong declension (no article)' })
    expect(within(strong).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'CaseMasculineFeminineNeuterPlural',
      'Nominativgutergutegutesgute',
    ])
    expect(
      within(screen.getByRole('table', { name: 'Weak declension (after der, die, das)' })).getByText(
        'der gute',
      ),
    ).toHaveAttribute('lang', 'de')
    expect(screen.queryByRole('table', { name: /Mixed/ })).not.toBeInTheDocument()
  })
})

describe('WordFormsSections: prepositions', () => {
  test('shows the case a preposition takes and what a contraction contracts', () => {
    renderForms(
      { preposition: { caseNote: null, contractionOf: 'in dem', governedCases: ['dative'] } },
      'im',
    )

    expect(screen.getByText('Takes the').parentElement).toHaveTextContent('Takes the Dativ')
    expect(screen.getByTestId('contraction')).toHaveTextContent('im = in dem')
  })

  test('shows both cases of a two-way preposition and its case note', () => {
    renderForms(
      {
        preposition: {
          caseNote: 'Two-way preposition: Akkusativ for movement, Dativ for location.',
          contractionOf: null,
          governedCases: ['accusative', 'dative'],
        },
      },
      'in',
    )

    expect(screen.getByText('Takes the').parentElement).toHaveTextContent('Takes the Akkusativ or Dativ')
    expect(
      screen.getByText('Two-way preposition: Akkusativ for movement, Dativ for location.'),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('contraction')).not.toBeInTheDocument()
  })
})

describe('WordFormsSections: other words', () => {
  test('shows nothing for a word without forms', () => {
    const { container } = renderForms({}, 'und')

    expect(container).toBeEmptyDOMElement()
  })
})
