import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { WordCollocations } from './word-collocations'
import { WordCompounds } from './word-compounds'
import { WordFamily } from './word-family'
import { WordFixedPrepositions } from './word-fixed-prepositions'
import { WordParts } from './word-parts'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function inEnglish(children: ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {children}
    </NextIntlClientProvider>,
  )
}

describe('the word page sections of a word relations (#25)', () => {
  test('fixed prepositions: the preposition with its case, the English and the example', () => {
    inEnglish(
      <WordFixedPrepositions
        fixedPrepositions={[
          {
            display: 'die Angst vor + Dat',
            english: 'fear of',
            example: { englishTranslation: 'She is not afraid of anything.', germanSentence: 'Sie hat vor nichts Angst.' },
            grammaticalCase: 'dative',
            pattern: 'vor etwas Angst haben',
            preposition: 'vor',
          },
        ]}
      />,
    )

    const section = screen.getByRole('region', { name: 'Fixed prepositions' })
    expect(within(section).getByText('vor etwas Angst haben')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('die Angst vor + Dat')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('vor + Dativ')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('fear of')).toHaveAttribute('lang', 'en')
    expect(within(section).getByText('Sie hat vor nichts Angst.')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('She is not afraid of anything.')).toHaveAttribute('lang', 'en')
  })

  test('collocations: says in words, in English and Bangla, when they are less certain ones (#230)', () => {
    const heu = {
      example: { englishTranslation: 'Fresh hay.', germanSentence: 'Frisches Heu.', link: null },
      grammaticalCase: null,
      partner: 'Heu',
      pattern: 'adjective-noun' as const,
      phrase: null,
      preposition: null,
      slug: null,
    }
    const english = 'Less certain: there is only weak evidence that the word goes with these.'
    const { unmount } = inEnglish(<WordCollocations collocations={[heu]} />)
    expect(screen.queryByText(english)).not.toBeInTheDocument()
    unmount()
    const certain = inEnglish(<WordCollocations collocations={[heu]} lessCertain />)
    expect(screen.getByRole('region', { name: 'Collocations' })).toHaveTextContent(english)
    certain.unmount()
    render(
      <NextIntlClientProvider locale="bn" messages={bnMessages}>
        <WordCollocations collocations={[heu]} lessCertain />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('region', { name: 'শব্দজোট' })).toHaveTextContent(
      'কম নিশ্চিত: এই শব্দগুলোর সঙ্গে শব্দটি যে বসে, তার প্রমাণ দুর্বল।',
    )
  })

  test('collocations: the pattern, the preposition and case, the example with English, the partner linked when a list word', () => {
    inEnglish(
      <WordCollocations
        collocations={[
          {
            example: { englishTranslation: 'I am afraid.', germanSentence: 'Ich habe Angst.', link: null },
            grammaticalCase: null,
            partner: 'haben',
            pattern: 'verb-object',
            phrase: null,
            preposition: null,
            slug: 'haben',
          },
          {
            example: { englishTranslation: 'She was trembling with fear.', germanSentence: 'Sie zitterte vor Angst.', link: null },
            grammaticalCase: null,
            partner: 'zittern',
            pattern: 'verb-prep-noun',
            phrase: 'vor Angst zittern',
            preposition: 'vor',
            slug: null,
          },
          {
            example: { englishTranslation: null, germanSentence: 'Die Angst wächst.', link: 'https://example.org/artikel' },
            grammaticalCase: 'dative',
            partner: 'vor',
            pattern: 'noun-preposition',
            phrase: null,
            preposition: null,
            slug: null,
          },
        ]}
      />,
    )

    const section = screen.getByRole('region', { name: 'Collocations' })
    const items = within(within(section).getByRole('list', { name: 'Collocations' })).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]).getByRole('link', { name: 'haben' })).toHaveAttribute('href', '/words/haben')
    expect(within(items[0]).getByText('Verb + object')).toBeVisible()
    expect(within(items[0]).getByText('I am afraid.')).toHaveAttribute('lang', 'en')
    expect(within(items[1]).queryByRole('link', { name: 'zittern' })).not.toBeInTheDocument()
    expect(within(items[1]).getByText('vor Angst zittern')).toHaveAttribute('lang', 'de')
    expect(within(items[1]).getByText('Sie zitterte vor Angst.')).toHaveAttribute('lang', 'de')
    expect(within(items[2]).getByText('+ Dativ')).toHaveAttribute('lang', 'de')
    expect(within(items[2]).getByRole('link', { name: 'News article' })).toHaveAttribute('href', 'https://example.org/artikel')
  })

  test('word family: each member with its relation, linked when a list word', () => {
    inEnglish(
      <WordFamily
        wordFamily={[
          { lemma: 'ängstlich', relation: 'derived', slug: 'aengstlich', via: null, wordType: 'adjective' },
          { lemma: 'verängstigen', relation: 'derived-of-derived', slug: null, via: 'ängstigen', wordType: 'verb' },
        ]}
      />,
    )

    const section = screen.getByRole('region', { name: 'Word family' })
    expect(within(section).getByRole('link', { name: 'ängstlich' })).toHaveAttribute('href', '/words/aengstlich')
    expect(within(section).queryByRole('link', { name: 'verängstigen' })).not.toBeInTheDocument()
    expect(within(section).getByText('verängstigen')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('via ängstigen')).toBeVisible()
    expect(within(section).getAllByText('Derived')[0]).toBeVisible()
  })

  test('how the word is built: the parts as written in the word, each lemma beside a differing form, linked when list words', () => {
    inEnglish(
      <WordParts
        headword="das Krankenhaus"
        wordParts={[
          { form: 'Krank', kind: 'compound', lemma: 'Kranker', role: 'part', slug: null },
          { form: 'en', kind: 'compound', lemma: null, role: 'linking', slug: null },
          { form: 'haus', kind: 'compound', lemma: 'Haus', role: 'part', slug: 'das-haus' },
        ]}
      />,
    )

    const section = screen.getByRole('region', { name: 'How the word is built' })
    // Krank + en + haus, as Wörter splits the word; the link keeps leading to the part's word.
    expect(within(section).getByText('Krank')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('en')).toHaveAttribute('lang', 'de')
    expect(within(section).getByRole('link', { name: 'haus' })).toHaveAttribute('href', '/words/das-haus')
    // The lemma where it differs from the written form.
    expect(within(section).getByText('(Kranker)')).toHaveAttribute('lang', 'de')
    expect(within(section).getByText('(Haus)')).toHaveAttribute('lang', 'de')
    expect(within(section).queryByText('Kranker')).not.toBeInTheDocument()
    expect(within(section).getByText('Linking element')).toBeVisible()
  })

  test('how the word is built: no lemma beside a part written as its lemma', () => {
    inEnglish(
      <WordParts
        headword="der Angsthase"
        wordParts={[
          { form: 'Angst', kind: 'compound', lemma: 'Angst', role: 'part', slug: 'die-angst' },
          { form: 'hase', kind: 'compound', lemma: 'Hase', role: 'part', slug: null },
        ]}
      />,
    )

    const section = screen.getByRole('region', { name: 'How the word is built' })
    expect(within(section).getByRole('link', { name: 'Angst' })).toHaveAttribute('href', '/words/die-angst')
    expect(within(section).queryByText('(Angst)')).not.toBeInTheDocument()
    expect(within(section).getByText('hase')).toBeVisible()
    expect(within(section).getByText('(Hase)')).toBeVisible()
  })

  test('how the word is built: a prefix is named by its role', () => {
    inEnglish(
      <WordParts
        headword="die Abfahrt"
        wordParts={[
          { form: 'Ab', kind: 'derivation', lemma: 'ab', role: 'prefix', slug: null },
          { form: 'fahrt', kind: 'derivation', lemma: 'Fahrt', role: 'part', slug: 'die-fahrt' },
        ]}
      />,
    )

    const section = screen.getByRole('region', { name: 'How the word is built' })
    expect(within(section).getByText('Ab')).toHaveAttribute('lang', 'de')
    expect(within(section).getByRole('link', { name: 'fahrt' })).toHaveAttribute('href', '/words/die-fahrt')
    expect(within(section).getByText('Prefix')).toBeVisible()
  })

  test('nothing is rendered for a word without data for a group', () => {
    const { container } = inEnglish(
      <>
        <WordFixedPrepositions fixedPrepositions={[]} />
        <WordCollocations collocations={[]} />
        <WordFamily wordFamily={[]} />
        <WordCompounds compounds={[]} headword="ja" wordType="particle" />
        <WordParts headword="ja" wordParts={[]} />
      </>,
    )

    expect(container).toBeEmptyDOMElement()
  })

  test('the sections have Bangla UI strings', () => {
    render(
      <NextIntlClientProvider locale="bn" messages={bnMessages}>
        <WordCompounds
          compounds={[{ lemma: 'Angsthase', linking: null, position: 'first', slug: null, wordType: 'noun' }]}
          headword="Angst"
          wordType="noun"
        />
      </NextIntlClientProvider>,
    )

    expect(screen.getByRole('region', { name: bnMessages.WordRelations.compoundsTitle })).toBeVisible()
    expect(Object.keys(bnMessages.WordRelations).sort()).toEqual(Object.keys(enMessages.WordRelations).sort())
  })
})
