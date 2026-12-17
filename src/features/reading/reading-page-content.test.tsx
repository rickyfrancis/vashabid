import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { ReadingPageContent } from './reading-page-content'
import type { ReadingPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const page: ReadingPageViewModel = {
  batch: 10,
  batchListed: true,
  comprehensibleInput: false,
  hidden: 0,
  learner: false,
  readCount: null,
  sentences: [
    {
      englishTranslation: 'I gave myself a book.',
      germanSentence: 'Ich schenkte mir ein Buch.',
      id: 1,
      kind: 'learner-sentence',
      recordingCredit: {
        license: 'CC BY-NC 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        speaker: 'gretelen',
        speakerUrl: 'https://tatoeba.org/en/user/profile/gretelen',
      },
      recordingUrl: 'https://tatoeba.org/audio/download/4751887',
      segments: [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { headword: 'schenken', slug: 'schenken', text: 'schenkte' },
        { text: ' mir ein Buch.' },
      ],
    },
    {
      englishTranslation: null,
      germanSentence: 'Na los!',
      id: 2,
      kind: 'film-tv-line',
      recordingCredit: null,
      recordingUrl: null,
      segments: [{ text: 'Na los!' }],
    },
  ],
}

function renderPage(viewModel: ReadingPageViewModel, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <ReadingPageContent page={viewModel} />
    </NextIntlClientProvider>,
  )
}

describe('ReadingPageContent', () => {
  test("shows the batch's sentences in order, in German, with translation, kind and recording", () => {
    renderPage(page)

    expect(screen.getByRole('heading', { level: 1, name: 'Reading after batch 10' })).toBeInTheDocument()
    const items = within(screen.getByTestId('reading-sentences')).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    const german = within(items[0]).getByText((_, element) => element?.textContent === 'Ich schenkte mir ein Buch.' && element.tagName === 'P')
    expect(german).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText('I gave myself a book.')).toBeInTheDocument()
    expect(within(items[0]).getByText('Learner sentence')).toBeInTheDocument()
    expect(within(items[0]).getByLabelText('Recording of “Ich schenkte mir ein Buch.”')).toHaveAttribute(
      'src',
      'https://tatoeba.org/audio/download/4751887',
    )
    // Next to the player, its credit (#54).
    expect(within(items[0]).getByRole('link', { name: /^gretelen/ })).toHaveAttribute(
      'href',
      'https://tatoeba.org/en/user/profile/gretelen',
    )
    expect(within(items[0]).getByRole('link', { name: /^CC BY-NC 4\.0/ })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-nc/4.0/',
    )
    expect(within(items[1]).queryByTestId('recording-credit')).not.toBeInTheDocument()
    expect(within(items[1]).getByText('Film and TV')).toBeInTheDocument()
    expect(items[1].querySelector('audio')).toBeNull()
  })

  test('opens shadowing on a sentence with a recording (#87)', () => {
    renderPage(page)

    const links = screen.getAllByRole('link', { name: /^Shadow/ })
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/en/shadowing?sentence=reading-1'])
    expect(links[0]).toHaveAccessibleName('Shadow “Ich schenkte mir ein Buch.”')
  })

  test('each linked word opens its word page', () => {
    renderPage(page)

    expect(screen.getByRole('link', { name: 'schenkte' })).toHaveAttribute('href', '/words/schenken')
    expect(screen.getByRole('link', { name: 'Ich' })).toHaveAttribute('href', '/words/ich')
  })

  test('links back to the batch page when the batch has one', () => {
    renderPage(page)
    expect(screen.getByRole('link', { name: 'Batch 10' })).toHaveAttribute('href', '/batches/10')

    renderPage({ ...page, batchListed: false })
    expect(screen.getAllByRole('link', { name: 'Batch 10' })).toHaveLength(1)
  })

  test('says how many sentences the learning options hide, and where to change that', () => {
    renderPage({ ...page, hidden: 2 })

    expect(screen.getByTestId('reading-hidden-sentences')).toHaveTextContent(
      '2 sentences are hidden: they contain a vulgar or offensive word, and your learning options hide such words.',
    )
    expect(screen.getByRole('link', { name: 'Change learning options' })).toHaveAttribute('href', '/settings')
  })

  test('a batch without sentences says so', () => {
    renderPage({ ...page, sentences: [] })

    expect(screen.getByText('This batch has no reading sentences yet.')).toBeInTheDocument()
  })

  test('the Bangla UI', () => {
    renderPage(page, 'bn')

    expect(screen.getByRole('heading', { level: 1, name: 'ব্যাচ 10-এর পরে পড়া' })).toBeInTheDocument()
  })
})
