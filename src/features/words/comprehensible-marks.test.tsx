import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import type { WordDetailExamplesViewModel } from './examples-view-model'
import { WordExamples } from './word-examples'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const example = {
  englishTranslation: null,
  grammarTopics: [],
  kind: 'learner-sentence' as const,
  meaningNumber: null,
  recordingCredit: null,
  recordingUrl: null,
}

/** The word page's examples with comprehensible input on: judged, sorted and marked. */
const judged: WordDetailExamplesViewModel = {
  examples: [
    {
      ...example,
      comprehension: { comprehensible: true, unknownWords: 0 },
      germanSentence: 'Ich gehe.',
      id: 2,
      segments: [{ headword: 'ich', slug: 'ich', text: 'Ich' }, { text: ' ' }, { current: true, mark: 'new-word', text: 'gehe' }, { text: '.' }],
    },
    {
      ...example,
      comprehension: { comprehensible: false, unknownWords: 2 },
      germanSentence: 'Tom geht nach Hause.',
      id: 1,
      segments: [
        { mark: 'unknown', text: 'Tom' },
        { text: ' ' },
        { current: true, mark: 'new-word', text: 'geht' },
        { text: ' ' },
        { headword: 'nach', slug: 'nach', text: 'nach' },
        { text: ' ' },
        { headword: 'das Haus', mark: 'unknown', slug: 'das-haus', text: 'Hause' },
        { text: '.' },
      ],
    },
  ],
  hiddenExamples: 0,
  newsSentences: [],
}

function renderExamples(view: WordDetailExamplesViewModel, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <WordExamples {...view} />
    </NextIntlClientProvider>,
  )
}

const items = () => within(screen.getByRole('region', { name: /German examples|জার্মান উদাহরণ/ })).getAllByRole('listitem')

describe('comprehensible input on the word page', () => {
  test('each example says whether it is comprehensible, or how many words are unknown', () => {
    renderExamples(judged)

    expect(items()[0]).toHaveTextContent('Comprehensible')
    expect(items()[1]).toHaveTextContent('2 unknown words')
    expect(screen.getByTestId('comprehensible-input-note')).toHaveTextContent(
      'sentences you can understand come first.',
    )
  })

  test('the new word and unknown words are marked in text a screen reader reads, not only in colour', () => {
    renderExamples(judged)

    const second = items()[1]
    expect(within(second).getByRole('link', { name: /^Hause ?\(unknown word\)$/ })).toHaveAttribute('href', '/words/das-haus')
    expect(within(second).getByText('Tom')).toHaveAttribute('data-mark', 'unknown')
    expect(within(second).getByText('geht').closest('[data-mark]')).toHaveAttribute('data-mark', 'new-word')
    expect(second).toHaveTextContent('Tom (unknown word) geht (new word) nach Hause (unknown word).')
  })

  test('in Bangla too', () => {
    renderExamples(judged, 'bn')

    expect(items()[0]).toHaveTextContent('বোধগম্য')
    expect(items()[1]).toHaveTextContent('২টি অজানা শব্দ')
    expect(within(items()[1]).getByRole('link', { name: /^Hause ?\(অজানা শব্দ\)$/ })).toBeInTheDocument()
  })

  test('with the option off: no note, no badges, no marks', () => {
    const plain: WordDetailExamplesViewModel = {
      ...judged,
      examples: judged.examples.map((entry) => ({
        ...entry,
        comprehension: undefined,
        segments: entry.segments.map((segment) => ({ ...segment, mark: undefined })),
      })),
    }
    const { container } = renderExamples(plain)

    expect(screen.queryByTestId('comprehensible-input-note')).not.toBeInTheDocument()
    expect(container.querySelector('[data-mark]')).toBeNull()
    expect(items()[1]).toHaveTextContent('Tom geht nach Hause.')
    expect(items()[1]).not.toHaveTextContent('unknown')
  })
})
