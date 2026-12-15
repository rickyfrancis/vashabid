import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../../messages/en.json'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { richTextParagraphs } from '@/lib/payload/fields'
import { fireEvent, render, screen, within } from '@/test/render'
import { GrammarDetailPageContent } from '../detail-page-content'
import type { GrammarDetailPageViewModel } from '../types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const perfekt: GrammarDetailPageViewModel = {
  category: 'Tenses',
  cefrLevel: 'A1',
  englishTitle: 'Perfekt with sein',
  examples: [],
  exerciseSets: [],
  firstBatch: 1,
  grammarExamples: [
    {
      englishTranslation: 'I have gone.',
      germanSentence: 'Ich bin gegangen.',
      recordingCredit: null,
      recordingUrl: null,
      segments: [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { headword: 'sein', slug: 'sein', text: 'bin' },
        { text: ' ' },
        { headword: 'gehen', slug: 'gehen', text: 'gegangen' },
        { text: '.' },
      ],
    },
  ],
  hiddenGrammarExamples: 0,
  links: [],
  name: 'Perfekt mit sein',
  order: 1,
  prerequisites: [],
  relatedWords: [],
  scenarios: [],
  sentenceShare: null,
  slug: 'perfekt-sein',
  summary: 'Verbs of motion form the Perfekt with sein.',
  support: { bangla: null, english: { commonMistakes: [], explanations: [{ credit: null, text: richTextParagraphs('With sein.') }] } },
  topics: [],
}

function renderTopic(topic: GrammarDetailPageViewModel) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <SupportModeProvider initialMode="en">
        <GrammarDetailPageContent topic={topic} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

describe('grammar topic page: linked example sentences', () => {
  test('each linked word of an example opens its word page; the sentence is one tab stop', () => {
    renderTopic(perfekt)

    const sentence = within(screen.getByRole('region', { name: 'Examples' })).getByText(
      (_, node) => node?.tagName === 'P' && node.textContent === 'Ich bin gegangen.',
    )
    expect(sentence).toHaveAttribute('lang', 'de')
    const links = within(sentence).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href'), link.tabIndex])).toEqual([
      ['Ich', '/words/ich', 0],
      ['bin', '/words/sein', -1],
      ['gegangen', '/words/gehen', -1],
    ])
    expect(links[0]).toHaveAccessibleDescription(
      'Each word links to its word page. Use the left and right arrow keys to move between the words of a sentence.',
    )
    links[0].focus()
    fireEvent.keyDown(links[0], { key: 'ArrowRight' })
    expect(links[1]).toHaveFocus()
  })

  test('says how many sentences "hide vulgar and offensive words" hides, with a link to the settings', () => {
    renderTopic({ ...perfekt, grammarExamples: [], hiddenGrammarExamples: 2 })

    const section = screen.getByRole('region', { name: 'Examples' })
    expect(section).toHaveTextContent(
      '2 examples are hidden: they contain a vulgar or offensive word, and your learning options hide such words.',
    )
    expect(within(section).getByRole('link', { name: 'Change learning options' })).toHaveAttribute('href', '/settings')
  })
})
