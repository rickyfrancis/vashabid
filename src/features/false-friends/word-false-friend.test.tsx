import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type { FalseFriendViewModel } from './types'
import { WordFalseFriend } from './word-false-friend'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const bekommen: FalseFriendViewModel = {
  englishWordGerman: 'werden',
  example: null,
  german: 'bekommen',
  id: 1,
  means: 'get; receive',
  notMeans: 'become',
  wordSlug: 'bekommen',
}

function renderNote(falseFriends: FalseFriendViewModel[], locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <WordFalseFriend falseFriends={falseFriends} />
    </NextIntlClientProvider>,
  )
}

/** The sentences of the note's entries, as read. */
const sentences = () => screen.getAllByTestId('word-false-friend-entry').map((entry) => entry.textContent)

type Parts = Pick<FalseFriendViewModel, 'englishWordGerman' | 'means' | 'notMeans'>

// means, notMeans, englishWordGerman: every combination, in both languages.
const combinations: [string, Parts, string, string][] = [
  [
    'all three',
    { englishWordGerman: 'werden', means: 'get; receive', notMeans: 'become' },
    'bekommen means “get; receive”, not “become”. In German, “become” is werden.',
    'bekommen শব্দের অর্থ “get; receive”, “become” নয়। জার্মানে “become” হলো werden।',
  ],
  [
    'no German counterpart',
    { englishWordGerman: null, means: 'get; receive', notMeans: 'become' },
    'bekommen means “get; receive”, not “become”.',
    'bekommen শব্দের অর্থ “get; receive”, “become” নয়।',
  ],
  [
    'no meaning',
    { englishWordGerman: 'werden', means: null, notMeans: 'become' },
    'bekommen does not mean “become”. In German, “become” is werden.',
    'bekommen শব্দের অর্থ “become” নয়। জার্মানে “become” হলো werden।',
  ],
  [
    'only the look-alike',
    { englishWordGerman: null, means: null, notMeans: 'become' },
    'bekommen does not mean “become”.',
    'bekommen শব্দের অর্থ “become” নয়।',
  ],
  // Without the look-alike, its German has nothing to hang on and is left out.
  [
    'no look-alike',
    { englishWordGerman: 'werden', means: 'get; receive', notMeans: null },
    'bekommen means “get; receive”.',
    'bekommen শব্দের অর্থ “get; receive”।',
  ],
  [
    'only the meaning',
    { englishWordGerman: null, means: 'get; receive', notMeans: null },
    'bekommen means “get; receive”.',
    'bekommen শব্দের অর্থ “get; receive”।',
  ],
  [
    'only the German counterpart',
    { englishWordGerman: 'werden', means: null, notMeans: null },
    'bekommen looks like an English word but means something else.',
    'bekommen দেখতে একটি ইংরেজি শব্দের মতো, কিন্তু অর্থ আলাদা।',
  ],
  [
    'none',
    { englishWordGerman: null, means: null, notMeans: null },
    'bekommen looks like an English word but means something else.',
    'bekommen দেখতে একটি ইংরেজি শব্দের মতো, কিন্তু অর্থ আলাদা।',
  ],
]

describe('WordFalseFriend', () => {
  test('a note with a name of its own, linking to the false friends page', () => {
    renderNote([bekommen])

    const note = screen.getByRole('note', { name: 'False friend' })
    expect(within(note).getByRole('heading', { level: 3, name: 'False friend' })).toBeInTheDocument()
    expect(within(note).getByRole('link', { name: 'All false friends' })).toHaveAttribute('href', '/false-friends')
  })

  test('in Bangla, the link uses the page’s Bangla name', () => {
    renderNote([bekommen], 'bn')

    expect(screen.getByRole('link', { name: 'সব ভুয়া বন্ধু দেখুন' })).toHaveAttribute('href', '/false-friends')
  })

  test('the German and the English words carry their own language', () => {
    renderNote([bekommen])

    const note = screen.getByRole('note')
    for (const german of within(note).getAllByText(/^(bekommen|werden)$/)) expect(german).toHaveAttribute('lang', 'de')
    for (const english of within(note).getAllByText(/^(get; receive|become)$/)) expect(english).toHaveAttribute('lang', 'en')
    expect(within(note).getAllByText('become')).toHaveLength(2)
  })

  test.each(combinations)('reads as whole sentences: %s (EN)', (_, parts, english) => {
    renderNote([{ ...bekommen, ...parts }])

    expect(sentences()).toEqual([english])
  })

  test.each(combinations)('reads as whole sentences: %s (BN)', (_, parts, __, bangla) => {
    renderNote([{ ...bekommen, ...parts }], 'bn')

    expect(sentences()).toEqual([bangla])
  })

  test('shows each entry of a word with two, in one note', () => {
    renderNote([bekommen, { ...bekommen, englishWordGerman: null, id: 2, means: null, notMeans: 'befit' }])

    expect(screen.getAllByRole('note')).toHaveLength(1)
    expect(sentences()).toEqual([
      'bekommen means “get; receive”, not “become”. In German, “become” is werden.',
      'bekommen does not mean “befit”.',
    ])
  })

  test('a word that is no false friend shows nothing', () => {
    const { container } = renderNote([])

    expect(container).toBeEmptyDOMElement()
  })
})
