import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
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

const gehen: WordDetailExamplesViewModel = {
  examples: [
    {
      englishTranslation: "I'm not going.",
      germanSentence: 'Ich gehe nicht.',
      id: 745,
      grammarTopics: [],
      segments: [{ text: 'Ich gehe nicht.' }],
      kind: 'learner-sentence',
      meaningNumber: 1,
      recordingCredit: {
        license: 'CC BY-NC 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        speaker: 'gretelen',
        speakerUrl: 'https://tatoeba.org/en/user/profile/gretelen',
      },
      recordingUrl: 'https://tatoeba.org/audio/download/745993',
    },
    {
      englishTranslation: null,
      germanSentence: 'Ich gehe über die Straße.',
      id: 746,
      grammarTopics: [],
      segments: [{ text: 'Ich gehe über die Straße.' }],
      kind: 'dictionary-example',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
    },
    {
      englishTranslation: "I'm going home.",
      germanSentence: 'Ich geh nach Hause.',
      id: 747,
      grammarTopics: [],
      segments: [{ text: 'Ich geh nach Hause.' }],
      kind: 'film-tv-line',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
    },
  ],
  hiddenExamples: 0,
  newsSentences: [
    {
      articleUrl: 'https://www.derstandard.at/story/3000000225044',
      date: '2024-06-20',
      englishTranslation: null,
      germanSentence: 'Warum ist das so, und wie geht das?',
      id: 748,
      grammarTopics: [],
      segments: [{ text: 'Warum ist das so, und wie geht das?' }],
      recordingCredit: null,
      recordingUrl: null,
      source: 'derstandard.at',
    },
  ],
}

function renderExamples(word: WordDetailExamplesViewModel = gehen) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <WordExamples {...word} />
    </NextIntlClientProvider>,
  )
}

describe('word examples', () => {
  test('lists the examples in order with their translation, kind and meaning', () => {
    renderExamples()

    const section = screen.getByRole('region', { name: 'German examples' })
    const items = within(section).getAllByRole('listitem')
    expect(items.map((item) => within(item).getByText(/^Ich/).textContent)).toEqual([
      'Ich gehe nicht.',
      'Ich gehe über die Straße.',
      'Ich geh nach Hause.',
    ])
    expect(within(items[0]).getByText('Ich gehe nicht.')).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText("I'm not going.")).toHaveAttribute('lang', 'en')
    expect(within(items[0]).getByText('Learner sentence')).toBeInTheDocument()
    expect(within(items[0]).getByText('Meaning 1')).toBeInTheDocument()
    expect(within(items[2]).getByText('Film and TV')).toBeInTheDocument()
    expect(within(items[1]).queryByText(/Meaning/)).not.toBeInTheDocument()
  })

  test('plays a recording where the example has one', () => {
    const { container } = renderExamples()

    const audios = container.querySelectorAll('audio')
    expect(audios).toHaveLength(1)
    expect(audios[0]).toHaveAttribute('src', 'https://tatoeba.org/audio/download/745993')
    expect(audios[0]).toHaveAttribute('preload', 'none')
    expect(audios[0]).toHaveAccessibleName('Recording of “Ich gehe nicht.”')
    // Next to the player, its credit (#54).
    expect(within(screen.getAllByRole('listitem')[0]).getByRole('link', { name: /^gretelen/ })).toHaveAttribute(
      'href',
      'https://tatoeba.org/en/user/profile/gretelen',
    )
    expect(within(screen.getAllByRole('listitem')[0]).getByRole('link', { name: /^CC BY-NC 4\.0/ })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-nc/4.0/',
    )
    expect(screen.getAllByTestId('recording-credit')).toHaveLength(1)
  })

  test('opens shadowing on an example with a recording (#87), loading the page: the browser grants it the microphone only then', () => {
    renderExamples()

    const links = screen.getAllByRole('link', { name: /^Shadow/ })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('Shadow “Ich gehe nicht.”')
    expect(links[0]).toHaveAttribute('href', '/en/shadowing?sentence=example-745')
  })

  test('plays the recording of a news sentence that has one', () => {
    renderExamples({
      ...gehen,
      examples: [],
      newsSentences: [{ ...gehen.newsSentences[0], recordingCredit: gehen.examples[0].recordingCredit, recordingUrl: 'https://example.org/audio/7.mp3' }],
    })

    const news = screen.getByRole('region', { name: 'Seen in the news' })
    const audio = within(news).getByLabelText('Recording of “Warum ist das so, und wie geht das?”')
    expect(audio.tagName).toBe('AUDIO')
    expect(audio).toHaveAttribute('src', 'https://example.org/audio/7.mp3')
    expect(audio).toHaveAttribute('preload', 'none')
    expect(within(news).getByTestId('recording-credit')).toHaveTextContent('gretelen')
  })

  test('shows the news sentences in their own section, with the article link and date', () => {
    renderExamples()

    const news = screen.getByRole('region', { name: 'Seen in the news' })
    expect(within(news).getByText('Warum ist das so, und wie geht das?')).toHaveAttribute('lang', 'de')
    const link = within(news).getByRole('link', { name: /derstandard\.at/ })
    expect(link).toHaveAttribute('href', 'https://www.derstandard.at/story/3000000225044')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(within(news).getByText('June 20, 2024')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'German examples' })).not.toHaveTextContent('Warum ist das so')
  })

  test('leaves out a section without sentences', () => {
    renderExamples({ examples: [], hiddenExamples: 0, newsSentences: [] })

    expect(screen.queryByRole('region', { name: 'German examples' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Seen in the news' })).not.toBeInTheDocument()
  })

  test('says when "hide vulgar and offensive words" hides the examples, with a link to the settings', () => {
    renderExamples({ examples: [], hiddenExamples: 17, newsSentences: [] })

    const section = screen.getByRole('region', { name: 'German examples' })
    expect(section).toHaveTextContent(
      '17 examples are hidden: they contain a vulgar or offensive word, and your learning options hide such words.',
    )
    expect(within(section).getByRole('link', { name: 'Change learning options' })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(within(section).queryByRole('listitem')).not.toBeInTheDocument()
  })
})

describe('word examples in Bangla (#43)', () => {
  const translated: WordDetailExamplesViewModel = {
    examples: [{ ...gehen.examples[0]!, banglaTranslation: 'আমি যাচ্ছি না।' }],
    hiddenExamples: 0,
    newsSentences: [{ ...gehen.newsSentences[0]!, banglaTranslation: 'খবর', englishTranslation: null }],
  }

  test('a Bangla reader reads each translation in Bangla', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SupportModeProvider initialMode="bn">
          <WordExamples {...translated} />
        </SupportModeProvider>
      </NextIntlClientProvider>,
    )

    expect(screen.getByText('আমি যাচ্ছি না।')).toHaveAttribute('lang', 'bn')
    expect(screen.getByText('খবর')).toHaveAttribute('lang', 'bn')
    expect(screen.queryByText("I'm not going.")).not.toBeInTheDocument()
  })
})

