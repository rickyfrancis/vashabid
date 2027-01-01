import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { GenderRulesPageContent } from './page-content'
import type { GenderRuleViewModel, GenderRulesPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const ung: GenderRuleViewModel = {
  anchor: 'rule-ung',
  article: 'die',
  ending: '-ung',
  examples: ['die Ordnung', 'die Ahnung'],
  exceptions: ['der Hornung'],
  families: 1838,
  familyExceptions: 8,
  listedOnWikipedia: true,
  listWordExceptions: 0,
  listWords: 570,
  note: 'nouns from verbs: die Zeitung, die Wohnung',
  nouns: 5332,
  reliability: 0.996,
  typeReliability: 0.998,
}

const page: GenderRulesPageViewModel = {
  referenceUrl: 'https://en.wikipedia.org/wiki/Grammatical_gender_in_German',
  rules: [
    ung,
    {
      ...ung,
      anchor: 'rule-ist',
      article: 'der',
      ending: '-ist',
      examples: ['der Polizist'],
      exceptions: [],
      listedOnWikipedia: false,
      listWords: 26,
      note: null,
      reliability: 0.993,
    },
  ],
  tendencies: [{ ...ung, anchor: 'rule-ik', ending: '-ik', examples: ['die Musik'], exceptions: ['der Streik'], listedOnWikipedia: false, note: null, nouns: null, reliability: 0.93 }],
}

function renderPage(viewModel: GenderRulesPageViewModel = page) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <GenderRulesPageContent page={viewModel} />
    </NextIntlClientProvider>,
  )
}

describe('GenderRulesPageContent', () => {
  test('lists each rule under its ending, with its article, reliability and how many list words follow it', () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Gender rules' })).toBeInTheDocument()
    const rules = screen.getAllByRole('article')
    expect(rules.map((rule) => rule.id)).toEqual(['rule-ung', 'rule-ist', 'rule-ik'])
    const first = rules[0]
    expect(first).toHaveAttribute('id', 'rule-ung')
    expect(within(first).getByRole('heading', { name: '-ung → die' })).toBeInTheDocument()
    expect(within(first).getByText('Reliability').nextSibling).toHaveTextContent('99.6%')
    expect(within(first).getByText('List words').nextSibling).toHaveTextContent('570 (0 exceptions)')
    expect(within(first).getByText('Nouns measured').nextSibling).toHaveTextContent('5,332')
    expect(within(first).getByText('die Ordnung')).toHaveAttribute('lang', 'de')
    expect(within(first).getByText('der Hornung')).toHaveAttribute('lang', 'de')
    expect(within(first).getByText('nouns from verbs: die Zeitung, die Wohnung')).toBeInTheDocument()
    expect(within(first).getByText('Listed on Wikipedia')).toBeInTheDocument()
    expect(within(rules[1]).queryByText('Listed on Wikipedia')).not.toBeInTheDocument()
    expect(within(rules[1]).queryByText('Exceptions')).not.toBeInTheDocument()
  })

  test('links the reference the measured rules can be compared with', () => {
    renderPage()

    expect(
      screen.getByRole('link', { name: 'Wikipedia: Grammatical gender in German' }),
    ).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Grammatical_gender_in_German')
  })

  test('says so when there are no gender rules yet', () => {
    renderPage({ ...page, rules: [], tendencies: [] })

    expect(screen.getByText('No gender rules yet.')).toBeInTheDocument()
    expect(screen.queryAllByRole('article')).toHaveLength(0)
  })

  test('lists the weaker endings in a section of their own (#280)', () => {
    renderPage()

    const section = screen.getByRole('region', { name: 'Often, but not always' })
    expect(within(section).getByRole('heading', { level: 3, name: '-ik → die' })).toBeInTheDocument()
    expect(within(section).getByText('93%')).toBeInTheDocument()
    expect(within(section).getByText('der Streik')).toHaveAttribute('lang', 'de')
  })
})
