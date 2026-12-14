import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import type { ReviewPreviewCounts } from './review-screen'
import type { ReviewCardView } from './review-view-model'

// The review screen with #88's review card options: collocation cards, the
// new ones a session brings, and a shared sentence with the tested word gapped.

const { answerReviewCard, startReview } = vi.hoisted(() => ({
  answerReviewCard: vi.fn(),
  startReview: vi.fn(),
}))

vi.mock('./review-actions', () => ({ answerReviewCard, startReview }))
vi.mock('./retired-words-actions', () => ({ moveRetiredWord: vi.fn(), removeRetiredWord: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { ReviewPageContent } from './review-screen'

const angstVor: ReviewCardView = {
  answer: 'vor',
  cardType: 'collocation',
  example: { english: 'He is afraid of the dog.', german: 'Er hat Angst vor dem Hund.' },
  grammaticalCase: 'dative',
  id: 21,
  prompt: 'die Angst ___',
  reps: 0,
  slug: 'vor',
  wordId: 1,
}

function renderPage(preview: ReviewPreviewCounts, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <ReviewPageContent preview={preview} retiredWords={[]} />
    </NextIntlClientProvider>,
  )
}

async function startWith(cards: ReviewCardView[], locale: 'bn' | 'en' = 'en') {
  startReview.mockResolvedValueOnce({ cards, status: 'started' })
  renderPage({ dueCards: 1, newWords: 0 }, locale)
  fireEvent.click(screen.getByRole('button', { name: locale === 'bn' ? 'রিভিউ শুরু করুন' : 'Start review' }))
  await screen.findByTestId('review-card')
}

beforeEach(() => {
  answerReviewCard.mockReset()
  startReview.mockReset()
  answerReviewCard.mockResolvedValue({ status: 'answered' })
})

describe('collocation cards on the review screen', () => {
  test('the new collocation cards a session brings count as something to review', () => {
    renderPage({ dueCards: 0, newCollocationCards: 2, newWords: 0 })

    expect(screen.getByTestId('review-preview')).toHaveTextContent(
      'No cards due · no new words today · 2 new collocation cards today',
    )
    expect(screen.getByRole('button', { name: 'Start review' })).toBeInTheDocument()
  })

  test('the pair with the gap first; the gapped word with its case, and the example, once shown', async () => {
    await startWith([angstVor])

    const card = screen.getByTestId('review-card')
    expect(within(card).getByText('Which word fills the gap?')).toBeInTheDocument()
    expect(within(card).getByText('die Angst ___')).toHaveAttribute('lang', 'de')
    expect(within(card).queryByText('vor')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))

    expect(within(card).getByText('vor')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('+ Dativ')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('Er hat Angst vor dem Hund.')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('He is afraid of the dog.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))
    expect(answerReviewCard).toHaveBeenCalledWith({ cardId: 21, rating: 'good', reps: 0, wordId: 1 })
  })

  test('in Bangla', async () => {
    await startWith([angstVor], 'bn')

    expect(within(screen.getByTestId('review-card')).getByText(bnMessages.Review.askCollocation)).toBeInTheDocument()
  })
})

const angstShared: ReviewCardView = {
  cardType: 'meaning',
  example: {
    english: 'I am afraid.',
    german: 'Ich habe Angst.',
    segments: [
      { headword: 'ich', slug: 'ich', text: 'Ich' },
      { text: ' ' },
      { headword: 'haben', slug: 'haben', text: 'habe' },
      { text: ' ' },
      { gap: true, text: 'Angst' },
      { text: '.' },
    ],
  },
  exampleId: 10,
  headword: 'die Angst',
  id: 31,
  meanings: ['fear'],
  reps: 2,
  slug: 'angst',
  wordId: 1,
}

const sentenceText = (text: string) => (_: string, node: Element | null) =>
  node?.tagName === 'P' && node.textContent === text

describe('shared-sentence cards on the review screen', () => {
  test('the tested word is a gap until the answer shows it; the other word stays a link', async () => {
    await startWith([angstShared])

    const card = screen.getByTestId('review-card')
    const sentence = within(card).getByText(sentenceText('Ich habe ___ (gap).'))
    expect(within(sentence).getByRole('link', { name: 'habe' })).toHaveAttribute('href', '/words/haben')

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))

    expect(within(card).getByText(sentenceText('Ich habe Angst.'))).toBeInTheDocument()
  })

  test('the answer names the sentence shown, for sentence rotation', async () => {
    await startWith([angstShared, { ...angstShared, exampleId: null, id: 32 }])

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))
    await screen.findByText('Card 2 of 2')
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Again' }))

    await vi.waitFor(() => expect(answerReviewCard).toHaveBeenCalledTimes(2))
    expect(answerReviewCard.mock.calls).toEqual([
      [{ cardId: 31, example: 10, rating: 'good', reps: 2, wordId: 1 }],
      [{ cardId: 32, example: null, rating: 'again', reps: 2, wordId: 1 }],
    ])
  })
})

