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

const sehen: WordDetailExamplesViewModel = {
  examples: [
    {
      englishTranslation: 'I see the dog.',
      germanSentence: 'Ich sehe den Hund.',
      id: 6,
      segments: [{ text: 'Ich sehe den Hund.' }],
      grammarTopics: [
        { slug: 'noun-gender', title: 'Noun gender' },
        { slug: 'accusative', title: 'The accusative case' },
      ],
      kind: 'learner-sentence',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
    },
    {
      englishTranslation: 'I see.',
      germanSentence: 'Ich sehe.',
      id: 5,
      segments: [{ text: 'Ich sehe.' }],
      grammarTopics: [],
      kind: 'learner-sentence',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
    },
  ],
  hiddenExamples: 0,
  newsSentences: [
    {
      articleUrl: 'https://www.zeit.de/1',
      date: '2024-06-20',
      englishTranslation: null,
      germanSentence: 'Man sieht den Unterschied.',
      id: 4,
      segments: [{ text: 'Man sieht den Unterschied.' }],
      grammarTopics: [{ slug: 'accusative', title: 'The accusative case' }],
      recordingCredit: null,
      recordingUrl: null,
      source: 'zeit.de',
    },
  ],
}

function renderExamples(locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <WordExamples {...sehen} />
    </NextIntlClientProvider>,
  )
}

describe('word examples: grammar in this sentence', () => {
  test('an example lists its grammar topics as links to the topic pages', () => {
    renderExamples()

    // The topics are a labelled group, not a nested list: each example stays one list item.
    const [withGrammar, without] = within(screen.getByRole('region', { name: 'German examples' })).getAllByRole(
      'listitem',
    )
    const grammar = within(withGrammar).getByRole('group', { name: 'Grammar in this sentence' })
    const links = within(grammar).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Noun gender', '/grammar/noun-gender'],
      ['The accusative case', '/grammar/accusative'],
    ])
    expect(within(without).queryByRole('group', { name: 'Grammar in this sentence' })).not.toBeInTheDocument()
  })

  test('a news sentence lists its grammar topics too', () => {
    renderExamples()

    const news = screen.getByRole('region', { name: 'Seen in the news' })
    const grammar = within(news).getByRole('group', { name: 'Grammar in this sentence' })
    expect(within(grammar).getByRole('link', { name: 'The accusative case' })).toHaveAttribute(
      'href',
      '/grammar/accusative',
    )
  })

  test('the Bangla UI names the list in Bangla', () => {
    renderExamples('bn')

    expect(screen.getAllByRole('group', { name: bnMessages.WordExamples.grammarTitle })).toHaveLength(2)
    expect(bnMessages.WordExamples.grammarTitle).not.toBe(enMessages.WordExamples.grammarTitle)
  })
})
