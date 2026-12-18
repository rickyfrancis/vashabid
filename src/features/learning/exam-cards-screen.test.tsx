import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import type { ReviewCardView } from './review-view-model'

const { answerReviewCard, startReview } = vi.hoisted(() => ({ answerReviewCard: vi.fn(), startReview: vi.fn() }))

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

// Phrase and mistake cards (#147) on the review page: the same page, ratings and keys as every card.

const phrase: ReviewCardView = {
  cardType: 'phrase',
  english: 'How about we …?',
  example: 'Wie wäre es, wenn wir morgen gehen?',
  german: 'Wie wäre es, wenn wir …?',
  id: 21,
  purpose: 'suggest',
  register: 'informal',
  reps: 0,
  wordId: 104,
}
const mistake: ReviewCardView = {
  better: 'weil ich krank bin',
  cardType: 'mistake',
  id: 22,
  passage: 'weil ich bin krank',
  reps: 2,
  topic: { name: 'Nebensätze', slug: 'subordinate-clauses' },
  why: { english: 'The verb goes last.', german: 'Das Verb steht am Ende.' },
  wordId: 22,
}

async function startWith(cards: ReviewCardView[], locale: 'bn' | 'en' = 'en') {
  startReview.mockResolvedValueOnce({ cards, status: 'started' })
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <ReviewPageContent preview={{ dueCards: cards.length, newWords: 0 }} retiredWords={[]} />
    </NextIntlClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: locale === 'bn' ? 'রিভিউ শুরু করুন' : 'Start review' }))
  await screen.findByTestId('review-card')
}

beforeEach(() => {
  answerReviewCard.mockReset()
  startReview.mockReset()
  answerReviewCard.mockResolvedValue({ status: 'answered' })
})

describe('phrase and mistake cards (#147)', () => {
  test('a phrase card: purpose, register and English first; the German phrase, its example and register once shown', async () => {
    await startWith([phrase, mistake])
    const card = screen.getByTestId('review-card')

    expect(within(card).getByText('Say it in German')).toBeInTheDocument()
    expect(within(card).getByText('Make a suggestion')).toBeInTheDocument()
    expect(within(card).getAllByText('Informal (du)')).toHaveLength(1)
    expect(within(card).getByText('How about we …?')).toBeInTheDocument()
    expect(within(card).queryByText('Wie wäre es, wenn wir …?')).not.toBeInTheDocument()

    fireEvent.keyDown(window, { code: 'Space', key: ' ' })

    expect(within(card).getByText('Wie wäre es, wenn wir …?')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('Wie wäre es, wenn wir morgen gehen?')).toHaveAttribute('lang', 'de')
    expect(within(card).getAllByText('Informal (du)')).toHaveLength(2)
    expect(within(card).queryByRole('link', { name: 'Open the word page' })).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: '3' })
    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    expect(answerReviewCard).toHaveBeenCalledWith({ cardId: 21, rating: 'good', reps: 0, wordId: 104 })
  })

  test('a mistake card: the learner’s own passage, asking for the right form; the better version, why and the topic once shown', async () => {
    await startWith([mistake])
    const card = screen.getByTestId('review-card')

    expect(within(card).getByText('Write it correctly')).toBeInTheDocument()
    expect(within(card).getByText('weil ich bin krank')).toHaveAttribute('lang', 'de')
    expect(within(card).queryByText('weil ich krank bin')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))

    expect(within(card).getByText('weil ich krank bin')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('The verb goes last.')).toHaveAttribute('lang', 'en')
    expect(within(card).getByText('Das Verb steht am Ende.')).toHaveAttribute('lang', 'de')
    expect(within(card).getByRole('link', { name: 'Grammar: Nebensätze' })).toHaveAttribute('href', '/grammar/subordinate-clauses#exercises')

    fireEvent.click(screen.getByRole('button', { name: 'Again' }))
    expect(answerReviewCard).toHaveBeenCalledWith({ cardId: 22, rating: 'again', reps: 2, wordId: 22 })
  })

  test('the overview counts the new phrase cards, and starts with only those', () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ReviewPageContent preview={{ dueCards: 0, newPhraseCards: 2, newWords: 0 }} retiredWords={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByTestId('review-preview')).toHaveTextContent('No cards due · no new words today · 2 new phrase cards')
    expect(screen.getByRole('button', { name: 'Start review' })).toBeInTheDocument()
  })

  test('in Bangla, the purpose and register are in Bangla; the phrase stays German and English', async () => {
    await startWith([phrase], 'bn')
    const card = screen.getByTestId('review-card')

    expect(within(card).getByText('একটি প্রস্তাব দিন')).toBeInTheDocument()
    expect(within(card).getByText('How about we …?')).toBeInTheDocument()
  })
})
