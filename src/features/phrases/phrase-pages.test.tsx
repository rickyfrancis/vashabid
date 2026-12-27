import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { render, screen, within } from '@/test/render'
import { PhraseDetailPageContent } from './phrase-detail-page-content'
import { PhraseListPageContent } from './phrase-list-page-content'
import type { PhraseDetailViewModel, PhraseListPageViewModel, WordPhrasesViewModel } from './types'
import { WordMainPhrase, WordPhrases } from './word-phrases'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function renderIn(children: ReactNode, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  )
}

const list: PhraseListPageViewModel = {
  filters: { page: 2 },
  pagination: { hasNextPage: true, hasPrevPage: true, page: 2, totalDocs: 120, totalPages: 3 },
  phrases: [
    { english: 'there is, there are', phrase: 'es gibt', slug: 'es-gibt', type: 'idiom', usageLabels: [] },
    { english: null, phrase: 'Mir nichts, dir nichts', slug: 'mir-nichts-dir-nichts', type: 'saying', usageLabels: ['outdated'] },
  ],
  word: null,
}

describe('PhraseListPageContent', () => {
  test('lists the phrases in order, German marked, each linked to its page with its type and English', () => {
    renderIn(<PhraseListPageContent page={list} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Phrases' })).toBeInTheDocument()
    expect(screen.getByText('120 phrases, most frequent first')).toBeInTheDocument()
    const items = within(screen.getByTestId('phrase-list')).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    const esGibt = within(items[0]).getByRole('link', { name: 'es gibt' })
    expect(esGibt).toHaveAttribute('href', '/phrases/es-gibt')
    expect(esGibt).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText('Idiom')).toBeInTheDocument()
    expect(within(items[0]).getByText('there is, there are')).toBeInTheDocument()
    expect(within(items[1]).getByText('Saying')).toBeInTheDocument()
    expect(within(items[1]).getByText('Outdated')).toBeInTheDocument()
  })

  test('pages keep the filter; a filtered list names its word and links back to it', () => {
    renderIn(
      <PhraseListPageContent
        page={{ ...list, filters: { page: 2, word: 'leid' }, word: { headword: 'leid', slug: 'leid' } }}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Phrases with leid' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to leid' })).toHaveAttribute('href', '/words/leid')
    expect(screen.getByRole('link', { name: 'All phrases' })).toHaveAttribute('href', '/phrases')
    const pagination = screen.getByRole('navigation', { name: 'Phrase pages' })
    expect(within(pagination).getByRole('link', { name: /Previous/ })).toHaveAttribute('href', '/phrases?word=leid')
    expect(within(pagination).getByRole('link', { name: /Next/ })).toHaveAttribute('href', '/phrases?word=leid&page=3')
  })

  test('in Bangla', () => {
    renderIn(<PhraseListPageContent page={list} />, 'bn')

    expect(screen.getByRole('heading', { level: 1, name: 'বাগধারা ও বাক্যাংশ' })).toBeInTheDocument()
    expect(screen.getByText('বাগধারা')).toBeInTheDocument()
  })
})

const sorry: PhraseDetailViewModel = {
  english: ["I'm sorry", 'I am sorry'],
  example: { english: "I'm sorry I'm late.", german: 'Es tut mir leid, dass ich zu spät bin.' },
  germanNote: 'Entschuldigung',
  phrase: 'es tut mir leid',
  slug: 'es-tut-mir-leid',
  type: 'fixed-phrase',
  types: ['fixed-phrase', 'expression'],
  usageLabels: ['regional'],
  variants: ['tut mir leid'],
  words: [
    { headword: 'es', isHeadword: false, slug: 'es' },
    { headword: 'leid', isHeadword: true, slug: 'leid' },
  ],
}

describe('PhraseDetailPageContent', () => {
  test('shows the phrase, variants, types, usage labels, English, German note and example; German marked', () => {
    renderIn(<PhraseDetailPageContent phrase={sorry} />)

    const heading = screen.getByRole('heading', { level: 1, name: 'es tut mir leid' })
    expect(heading).toHaveAttribute('lang', 'de')
    expect(screen.getByText('tut mir leid')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('Fixed phrase')).toBeInTheDocument()
    expect(screen.getByText('Expression')).toBeInTheDocument()
    expect(screen.getByText('Regional')).toBeInTheDocument()
    expect(screen.getByText("I'm sorry")).toBeInTheDocument()
    expect(screen.getByText('I am sorry')).toBeInTheDocument()
    expect(screen.getByText('Entschuldigung')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('Es tut mir leid, dass ich zu spät bin.')).toHaveAttribute('lang', 'de')
    expect(screen.getByText("I'm sorry I'm late.")).toBeInTheDocument()
  })

  test('links each of its words to the word page, the headword marked', () => {
    renderIn(<PhraseDetailPageContent phrase={sorry} />)

    const words = screen.getByRole('list', { name: 'Words in this phrase' })
    expect(within(words).getByRole('link', { name: 'es' })).toHaveAttribute('href', '/words/es')
    const leid = within(words).getByRole('link', { name: /leid/ })
    expect(leid).toHaveAttribute('href', '/words/leid')
    expect(leid).toHaveTextContent('Headword')
    expect(screen.getByRole('link', { name: 'All phrases' })).toHaveAttribute('href', '/phrases')
  })

  test('leaves out what a phrase lacks', () => {
    renderIn(
      <PhraseDetailPageContent
        phrase={{ ...sorry, english: [], example: null, germanNote: null, usageLabels: [], variants: [], words: [] }}
      />,
    )

    expect(screen.queryByText('Variants')).not.toBeInTheDocument()
    expect(screen.queryByText('Example')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Words in this phrase' })).not.toBeInTheDocument()
    expect(screen.getByText('No English meaning yet.')).toBeInTheDocument()
  })
})

const leidPhrases: WordPhrasesViewModel = {
  mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid', slug: 'es-tut-mir-leid' },
  phrases: [
    { english: "I'm sorry", phrase: 'es tut mir leid', slug: 'es-tut-mir-leid', type: 'fixed-phrase', usageLabels: [] },
  ],
  total: 14,
  wordSlug: 'leid',
}

describe("A word page's phrases", () => {
  test('the main phrase as the H1 with its English, linked to its phrase page; the word after it', () => {
    renderIn(<WordMainPhrase headword="leid" mainPhrase={leidPhrases.mainPhrase!} />)

    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveAttribute('lang', 'de')
    expect(within(heading).getByRole('link', { name: 'es tut mir leid' })).toHaveAttribute('href', '/phrases/es-tut-mir-leid')
    expect(screen.getByText("I'm sorry")).toBeInTheDocument()
    expect(screen.getByTestId('word-main-phrase-headword')).toHaveTextContent('leid — mostly learnt in this phrase')
  })

  test('a main phrase without a phrase page is not a link', () => {
    renderIn(<WordMainPhrase headword="die Ordnung" mainPhrase={{ english: null, phrase: 'in Ordnung', slug: null }} />)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('in Ordnung')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  test('in the Bangla UI the word stays German', () => {
    renderIn(<WordMainPhrase headword="leid" mainPhrase={leidPhrases.mainPhrase!} />, 'bn')

    const line = screen.getByTestId('word-main-phrase-headword')
    expect(line).toHaveTextContent('leid — সাধারণত এই বাক্যাংশে শেখা হয়')
    expect(within(line).getByText('leid')).toHaveAttribute('lang', 'de')
  })

  test('lists the first phrases and links to all phrases with the word', () => {
    renderIn(<WordPhrases headword="leid" phrases={leidPhrases} />)

    const section = screen.getByRole('region', { name: 'Phrases with leid' })
    expect(within(section).getByRole('link', { name: 'es tut mir leid' })).toHaveAttribute('href', '/phrases/es-tut-mir-leid')
    expect(within(section).getByRole('link', { name: 'All 14 phrases with leid' })).toHaveAttribute(
      'href',
      '/phrases?word=leid',
    )
  })

  test('the count is formatted as a number', () => {
    renderIn(<WordPhrases headword="der / die / das" phrases={{ ...leidPhrases, total: 4688, wordSlug: 'der-die-das' }} />)

    expect(screen.getByRole('link', { name: 'All 4,688 phrases with der / die / das' })).toBeInTheDocument()
  })

  test('no link to more when the list holds every phrase; nothing without phrases', () => {
    const { unmount } = renderIn(<WordPhrases headword="leid" phrases={{ ...leidPhrases, total: 1 }} />)
    expect(screen.queryByRole('link', { name: /All 1 phrase/ })).not.toBeInTheDocument()
    unmount()

    const { container } = renderIn(<WordPhrases headword="leid" phrases={{ ...leidPhrases, phrases: [], total: 0 }} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('phrases in Bangla (#43)', () => {
  const inBanglaSupport = (children: ReactNode, mode: 'bn' | 'en' = 'bn') =>
    renderIn(<SupportModeProvider initialMode={mode}>{children}</SupportModeProvider>)
  const sorry: PhraseDetailViewModel = {
    banglaExplanation: 'ক্ষমা চাওয়া',
    banglaMeaning: 'দুঃখিত',
    english: ["I'm sorry"],
    example: { banglaTranslation: 'দেরির জন্য দুঃখিত।', english: "I'm sorry I'm late.", german: 'Es tut mir leid.' },
    germanNote: null,
    phrase: 'es tut mir leid',
    slug: 'es-tut-mir-leid',
    type: 'fixed-phrase',
    types: ['fixed-phrase'],
    usageLabels: [],
    variants: [],
    words: [],
  }

  test('a phrase page gives a Bangla reader its meaning, explanation and example translation', () => {
    inBanglaSupport(<PhraseDetailPageContent phrase={sorry} />)

    for (const text of ['দুঃখিত', 'ক্ষমা চাওয়া', 'দেরির জন্য দুঃখিত।']) expect(screen.getByText(text)).toHaveAttribute('lang', 'bn')
    expect(screen.queryByText("I'm sorry")).not.toBeInTheDocument()
    expect(screen.queryByText("I'm sorry I'm late.")).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Meaning' })).toBeInTheDocument()
  })

  test('and an English reader the English', () => {
    inBanglaSupport(<PhraseDetailPageContent phrase={sorry} />, 'en')

    expect(screen.getByText("I'm sorry")).toBeInTheDocument()
    expect(screen.queryByText('ক্ষমা চাওয়া')).not.toBeInTheDocument()
    expect(screen.queryByText('দুঃখিত')).not.toBeInTheDocument()
  })

  test('an English reader of a phrase with only a Bangla meaning is told there is no English one', () => {
    inBanglaSupport(<PhraseDetailPageContent phrase={{ ...sorry, english: [] }} />, 'en')

    expect(screen.getByText('No English meaning yet.')).toBeInTheDocument()
    expect(screen.queryByText('দুঃখিত')).not.toBeInTheDocument()
  })

  test('a phrase card and a word’s main phrase show the meaning', () => {
    inBanglaSupport(
      <>
        <WordMainPhrase headword="leid" mainPhrase={{ ...leidPhrases.mainPhrase!, banglaMeaning: 'দুঃখিত' }} />
        <WordPhrases headword="leid" phrases={{ ...leidPhrases, phrases: [{ ...leidPhrases.phrases[0]!, banglaMeaning: 'মাফ করবেন' }] }} />
      </>,
    )

    expect(screen.getByText('দুঃখিত')).toHaveAttribute('lang', 'bn')
    expect(screen.getByText('মাফ করবেন')).toHaveAttribute('lang', 'bn')
    expect(screen.queryByText("I'm sorry")).not.toBeInTheDocument()
  })
})

