import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { WordReadingSentences } from './word-reading-sentences'
import type { WordReadingSentenceViewModel } from './word-reading-sentences-service'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const sentence = (id: number, batch: number, germanSentence: string): WordReadingSentenceViewModel => ({
  batch,
  englishTranslation: null,
  germanSentence,
  id,
  kind: 'learner-sentence',
  recordingCredit: null,
  recordingUrl: null,
  segments: [{ text: germanSentence }],
})

const two: WordReadingSentenceViewModel[] = [
  {
    ...sentence(1, 2, 'Ich sehe den Hund.'),
    englishTranslation: 'I see the dog.',
    recordingCredit: {
      license: 'CC BY-NC 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
      speaker: 'wolf',
      speakerUrl: null,
    },
    recordingUrl: 'https://tatoeba.org/audio/download/1',
    segments: [{ text: 'Ich sehe den ' }, { headword: 'Hund', slug: 'der-hund', text: 'Hund' }, { text: '.' }],
  },
  sentence(2, 7, 'Der Hund schläft.'),
]

function renderSection(sentences: WordReadingSentenceViewModel[], noteShownAbove = false) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <WordReadingSentences noteShownAbove={noteShownAbove} sentences={sentences} />
    </NextIntlClientProvider>,
  )
}

describe('reading sentences on a word page', () => {
  test('shows each with its translation, recording and credit, word links and its batch’s reading page', () => {
    renderSection(two)

    const section = screen.getByRole('region', { name: 'In the reading sentences' })
    const [first, second] = within(section).getAllByRole('listitem')
    expect(within(first).getByRole('link', { name: 'Hund' })).toHaveAttribute('href', '/words/der-hund')
    expect(first.querySelector('p[lang="de"]')).toHaveTextContent('Ich sehe den Hund.')
    expect(within(first).getByText('I see the dog.')).toHaveAttribute('lang', 'en')
    expect(within(first).getByLabelText('Recording of “Ich sehe den Hund.”')).toHaveAttribute(
      'src',
      'https://tatoeba.org/audio/download/1',
    )
    expect(within(first).getByTestId('recording-credit')).toHaveTextContent('wolf')
    expect(within(first).getByRole('link', { name: 'Reading after batch 2' })).toHaveAttribute('href', '/batches/2/reading')
    expect(within(second).getByRole('link', { name: 'Reading after batch 7' })).toHaveAttribute('href', '/batches/7/reading')
    expect(second.querySelector('audio')).toBeNull()
  })

  test('says how each reads with comprehensible input on', () => {
    renderSection([{ ...two[0], comprehension: { comprehensible: true, unknownWords: 0 } }])

    expect(screen.getByText('Comprehensible')).toBeInTheDocument()
    expect(screen.getByText(/Comprehensible input is on/)).toBeInTheDocument()
  })

  test('does not repeat the comprehensible input note the examples already show', () => {
    renderSection([{ ...two[0], comprehension: { comprehensible: true, unknownWords: 0 } }], true)

    expect(screen.getByText('Comprehensible')).toBeInTheDocument()
    expect(screen.queryByTestId('comprehensible-input-note')).not.toBeInTheDocument()
  })

  test('is left out without a sentence', () => {
    const { container } = renderSection([])
    expect(container).toBeEmptyDOMElement()
  })
})
