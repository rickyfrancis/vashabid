import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type { WordDetailMeaningsViewModel } from './meanings-view-model'
import { WordMeanings } from './word-meanings'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const machen: WordDetailMeaningsViewModel = {
  meanings: [
    {
      antonyms: [{ flagged: false, slug: null, term: 'unterlassen', usageLabels: [] }],
      definitionGerman: 'tun, tätigen, handeln',
      englishGloss: 'to do, perform',
      englishTerms: ['do', 'perform'],
      homograph: null,
      meaningId: 'aaaaaaaaaaaaaaa1',
      qualifier: null,
      synonyms: [
        { flagged: false, slug: 'tun', term: 'tun', usageLabels: [] },
        { flagged: true, slug: null, term: 'werkeln', usageLabels: ['colloquial'] },
      ],
      topics: [{ name: 'Arbeit & Beruf', slug: 'arbeit-und-beruf' }],
      usageLabels: [],
    },
    {
      antonyms: [],
      definitionGerman: 'koten oder urinieren',
      englishGloss: null,
      englishTerms: [],
      homograph: 2,
      meaningId: 'aaaaaaaaaaaaaaa2',
      qualifier: 'of a child',
      synonyms: [],
      topics: [],
      usageLabels: ['euphemistic', 'colloquial'],
    },
  ],
  topSynonyms: {
    antonyms: [{ flagged: false, slug: null, term: 'unterlassen', usageLabels: [] }],
    synonyms: [
      { flagged: false, slug: 'tun', term: 'tun', usageLabels: [] },
      { flagged: false, slug: null, term: 'fertigen', usageLabels: ['formal'] },
    ],
  },
  wordSynonyms: {
    antonyms: [{ flagged: false, slug: null, term: 'sein lassen', usageLabels: [] }],
    synonyms: [{ flagged: false, slug: null, term: 'ableisten', usageLabels: [] }],
  },
}

function renderMeanings(word: WordDetailMeaningsViewModel = machen) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WordMeanings word={word} />
    </NextIntlClientProvider>,
  )
}

describe('WordMeanings', () => {
  test("lists the meanings in Wörter's order, each with its usage labels, definition and English", () => {
    renderMeanings()

    const list = screen.getByRole('list', { name: 'Dictionary meanings' })
    const items = within(list).getAllByRole('listitem', { name: /^Meaning \d/ })
    expect(items).toHaveLength(2)

    expect(within(items[0]).getByText('tun, tätigen, handeln')).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText('do, perform')).toHaveAttribute('lang', 'en')
    expect(within(items[0]).getByText('to do, perform')).toHaveAttribute('lang', 'en')
    expect(within(items[0]).queryByRole('list', { name: 'Usage labels' })).not.toBeInTheDocument()

    const labels = within(items[1]).getByRole('list', { name: 'Usage labels' })
    expect(within(labels).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Euphemistic',
      'Colloquial',
    ])
    expect(within(items[1]).getByText('of a child')).toBeVisible()
    expect(within(items[1]).getByText('koten oder urinieren')).toBeVisible()
  })

  test("links a meaning's topics to the words with that topic, and shows none where there is none", () => {
    renderMeanings()

    const items = screen.getAllByRole('listitem', { name: /^Meaning \d/ })
    const topics = within(items[0]).getByRole('list', { name: 'Topics of this meaning' })
    expect(within(topics).getByRole('link', { name: 'Arbeit & Beruf' })).toHaveAttribute('href', '/words?topic=arbeit-und-beruf')
    expect(within(items[1]).queryByRole('list', { name: 'Topics of this meaning' })).not.toBeInTheDocument()
  })

  test('links synonyms that are list words to their pages and shows the others as plain terms', () => {
    renderMeanings()

    const [first] = within(screen.getByRole('list', { name: 'Dictionary meanings' })).getAllByRole('listitem', {
      name: /^Meaning \d/,
    })
    const synonyms = within(first).getByRole('list', { name: 'Synonyms' })
    expect(within(synonyms).getByRole('link', { name: 'tun' })).toHaveAttribute('href', '/words/tun')
    expect(within(synonyms).queryByRole('link', { name: /werkeln/ })).not.toBeInTheDocument()
    expect(within(synonyms).getByText('werkeln')).toBeVisible()
    expect(within(synonyms).getByText('(Colloquial)')).toBeVisible()
    expect(within(within(first).getByRole('list', { name: 'Antonyms' })).getByText('unterlassen')).toBeVisible()
  })

  test("shows the word's top synonyms and antonyms and its word-level synonyms", () => {
    renderMeanings()

    const top = screen.getByRole('list', { name: 'Top synonyms' })
    expect(within(top).getByRole('link', { name: 'tun' })).toHaveAttribute('href', '/words/tun')
    expect(within(top).getByText('fertigen')).toBeVisible()
    expect(within(screen.getByRole('list', { name: 'Top antonyms' })).getByText('unterlassen')).toBeVisible()
    const more = screen.getByRole('list', { name: 'More synonyms' })
    expect(within(more).getByText('ableisten')).toBeVisible()
    expect(within(more).queryByText('sein lassen')).not.toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'More antonyms' })).getByText('sein lassen')).toBeVisible()
  })

  test('shows nothing for a word without meanings or synonyms', () => {
    const { container } = renderMeanings({
      meanings: [],
      topSynonyms: { antonyms: [], synonyms: [] },
      wordSynonyms: { antonyms: [], synonyms: [] },
    })

    expect(container).toBeEmptyDOMElement()
  })
})
