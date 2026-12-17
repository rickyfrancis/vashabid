import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import { LinkedSentence } from './linked-sentence'
import type { SentenceSegment } from './sentence-links-view-model'
import type { WordDetailExamplesViewModel } from './examples-view-model'
import { WordExamples } from './word-examples'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const examples: WordDetailExamplesViewModel = {
  examples: [
    {
      englishTranslation: 'I went home.',
      germanSentence: 'Ich ging nach Hause.',
      id: 9,
      grammarTopics: [],
      kind: 'learner-sentence',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
      segments: [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { current: true, text: 'ging' },
        { text: ' ' },
        { headword: 'nach', slug: 'nach', text: 'nach' },
        { text: ' ' },
        { headword: 'das Haus', slug: 'das-haus', text: 'Hause' },
        { text: '.' },
      ],
    },
    {
      englishTranslation: null,
      germanSentence: 'Er ging heim.',
      id: 8,
      grammarTopics: [],
      kind: 'dictionary-example',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
      segments: [{ headword: 'er', slug: 'er', text: 'Er' }, { text: ' ' }, { current: true, text: 'ging' }, { text: ' heim.' }],
    },
  ],
  hiddenExamples: 0,
  newsSentences: [
    {
      articleUrl: null,
      date: null,
      englishTranslation: null,
      germanSentence: 'Sie ging.',
      id: 7,
      grammarTopics: [],
      recordingCredit: null,
      recordingUrl: null,
      segments: [{ headword: 'sie', slug: 'sie', text: 'Sie' }, { text: ' ' }, { current: true, text: 'ging' }, { text: '.' }],
      source: null,
    },
  ],
}

function renderExamples(view: WordDetailExamplesViewModel = examples) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <WordExamples {...view} />
    </NextIntlClientProvider>,
  )
}

function sentence(text: string): HTMLElement {
  const element = screen.getAllByText((_, node) => node?.tagName === 'P' && node.textContent === text)[0]
  if (!element) throw new Error(`No sentence ${text}`)
  return element
}

describe('linked sentences', () => {
  test('every linked word of a German sentence opens its word page; the page’s own word and unlinked words are text', () => {
    renderExamples()

    const first = sentence('Ich ging nach Hause.')
    expect(first).toHaveAttribute('lang', 'de')
    expect(within(first).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Ich', '/words/ich'],
      ['nach', '/words/nach'],
      ['Hause', '/words/das-haus'],
    ])
    expect(within(first).getByRole('link', { name: 'Hause' })).toHaveAttribute('title', 'das Haus')
    expect(within(first).queryByRole('link', { name: 'ging' })).not.toBeInTheDocument()
    expect(within(sentence('Sie ging.')).getByRole('link', { name: 'Sie' })).toHaveAttribute('href', '/words/sie')
  })

  test('a sentence is one tab stop: the arrow keys, Home and End move between its words', () => {
    renderExamples()
    const [ich, nach, hause] = within(sentence('Ich ging nach Hause.')).getAllByRole('link')

    expect([ich, nach, hause].map((link) => link.tabIndex)).toEqual([0, -1, -1])
    expect(within(sentence('Er ging heim.')).getByRole('link', { name: 'Er' }).tabIndex).toBe(0)

    ich.focus()
    fireEvent.keyDown(ich, { key: 'ArrowRight' })
    expect(nach).toHaveFocus()
    expect([ich, nach, hause].map((link) => link.tabIndex)).toEqual([-1, 0, -1])
    fireEvent.keyDown(nach, { key: 'End' })
    expect(hause).toHaveFocus()
    fireEvent.keyDown(hause, { key: 'ArrowRight' })
    expect(hause).toHaveFocus()
    fireEvent.keyDown(hause, { key: 'Home' })
    expect(ich).toHaveFocus()
    fireEvent.keyDown(ich, { key: 'ArrowLeft' })
    expect(ich).toHaveFocus()
  })

  test('says how to move between the words, once per section', () => {
    renderExamples()

    const [ich] = within(sentence('Ich ging nach Hause.')).getAllByRole('link')
    expect(ich).toHaveAccessibleDescription(
      'Each word links to its word page. Use the left and right arrow keys to move between the words of a sentence.',
    )
  })

  test('hidden sentences are counted in the examples section, above the ones still shown', () => {
    renderExamples({ ...examples, hiddenExamples: 2 })

    const section = screen.getByRole('region', { name: 'German examples' })
    expect(section).toHaveTextContent(
      '2 examples are hidden: they contain a vulgar or offensive word, and your learning options hide such words.',
    )
    expect(within(section).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getAllByRole('heading', { name: 'German examples' })).toHaveLength(1)
  })
})

describe('LinkedSentence when its sentence changes (a review card moving on)', () => {
  const segmentsOf = (...words: string[]): SentenceSegment[] =>
    words.flatMap((word, index) => [
      ...(index > 0 ? [{ text: ' ' }] : []),
      { headword: word, slug: word.toLowerCase(), text: word },
    ])

  test('the next sentence keeps one tab stop, on its first word, though the last one had more words', () => {
    const { rerender } = render(<LinkedSentence segments={segmentsOf('Er', 'ist', 'ein', 'Mann')} />)
    const first = screen.getAllByRole('link')
    first[0].focus()
    fireEvent.keyDown(first[0], { key: 'End' })
    expect(first[3]).toHaveFocus()

    rerender(<LinkedSentence segments={segmentsOf('Ich', 'gehe')} />)

    expect(screen.getAllByRole('link').map((link) => [link.textContent, link.tabIndex])).toEqual([
      ['Ich', 0],
      ['gehe', -1],
    ])
  })
})
