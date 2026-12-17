import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import type { PatternQuestion } from './patterns'
import type { PatternCardView, ReviewCardView } from './review-view-model'

// Pattern cards on the review screen (#94): one typed answer, article and
// noun, the server's verdict, then a rating (right) or the next card (wrong).

const { answerReviewCard, checkFormCard, startReview } = vi.hoisted(() => ({
  answerReviewCard: vi.fn(),
  checkFormCard: vi.fn(),
  startReview: vi.fn(),
}))

vi.mock('./review-actions', () => ({ answerReviewCard, checkFormCard, startReview }))
vi.mock('./retired-words-actions', () => ({ moveRetiredWord: vi.fn(), removeRetiredWord: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { ReviewPageContent } from './review-screen'

const card = (question: Partial<PatternQuestion> = {}): PatternCardView => ({
  cardType: 'pattern',
  id: 51,
  meanings: ['woman', 'wife'],
  question: { articleKind: 'definite', grammaticalCase: 'dative', noun: 'die Frau', plural: false, preposition: 'mit', ...question },
  reps: 2,
  slug: 'die-frau',
  wordId: 112,
})

async function startWith(cards: ReviewCardView[], locale: 'bn' | 'en' = 'en') {
  startReview.mockResolvedValueOnce({ cards, status: 'started' })
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <ReviewPageContent preview={{ dueCards: 1, newWords: 0 }} retiredWords={[]} />
    </NextIntlClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: locale === 'bn' ? 'রিভিউ শুরু করুন' : 'Start review' }))
  return screen.findByTestId('review-card')
}

const field = () => screen.getByRole<HTMLInputElement>('textbox')
function answer(typed: string) {
  fireEvent.change(field(), { target: { value: typed } })
  fireEvent.submit(field().form!)
}

beforeEach(() => {
  for (const action of [answerReviewCard, checkFormCard, startReview]) action.mockReset()
  answerReviewCard.mockResolvedValue({ status: 'answered' })
})

describe('asking', () => {
  test('the noun after its preposition, the case and the article named in words, in one focused German field', async () => {
    const shown = await startWith([card()])

    expect(within(shown).getByTestId('pattern-question')).toHaveTextContent('mit ___ gap (die Frau)')
    expect(within(shown).getByText('Dativ')).toHaveAttribute('lang', 'de')
    expect(shown).toHaveTextContent('Dativ, definite article (der/die/das)')
    expect(field()).toHaveAccessibleName('Article and noun')
    expect(field()).toHaveAttribute('lang', 'de')
    expect(field()).toHaveFocus()
    expect(within(shown).getByRole('toolbar', { name: 'German letters' })).toBeInTheDocument()
    // Nothing of the answer, and no button that shows it.
    expect(shown).not.toHaveTextContent('der Frau')
    expect(screen.queryByRole('button', { name: 'Show answer' })).toBeNull()
  })

  test('a screen reader hears the question with the field', async () => {
    await startWith([card()])

    const described = field().getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent)
    expect(described.join(' ')).toMatch(/mit.*gap.*die Frau.*Dativ, definite article/)
  })

  test.each([
    [{ articleKind: 'indefinite' }, 'Dativ, indefinite article (ein/eine)'],
    [{ grammaticalCase: 'genitive', plural: true, preposition: 'wegen' }, 'Genitiv plural, definite article (der/die/das)'],
    [{ articleKind: 'indefinite', grammaticalCase: 'accusative', plural: true, preposition: 'für' }, 'Akkusativ plural, indefinite article (kein)'],
  ] satisfies [Partial<PatternQuestion>, string][])('%j', async (question, words) => {
    expect(await startWith([card(question)])).toHaveTextContent(words)
  })

  test('in Bangla', async () => {
    const shown = await startWith([card()], 'bn')

    expect(shown).toHaveTextContent('Dativ, নির্দিষ্ট আর্টিকেল (der/die/das)')
    expect(field()).toHaveAccessibleName('আর্টিকেল ও বিশেষ্য')
  })
})

describe('a right answer', () => {
  test('is checked as typed for the noun shown, then rated hard, good or easy', async () => {
    checkFormCard.mockResolvedValue({ forms: [{ accepted: ['dem Mann', 'dem Manne'], right: true }], status: 'right' })
    await startWith([card()])
    answer('dem Manne')

    const shown = await screen.findByTestId('review-answer')
    expect(checkFormCard).toHaveBeenCalledWith({ cardId: 51, reps: 2, typed: ['dem Manne'], wordId: 112 })
    expect(shown).toHaveTextContent('That is right')
    expect(within(shown).getByText('dem Manne')).toBeInTheDocument()
    expect(shown).toHaveTextContent('also dem Mann')
    expect(within(shown).getByText('woman; wife')).toBeInTheDocument()
    expect(within(shown).getByRole('link')).toHaveAttribute('href', '/words/die-frau')
    expect(screen.queryByRole('button', { name: 'Again' })).toBeNull()

    fireEvent.keyDown(window, { key: '3' })
    await screen.findByTestId('review-summary')
    expect(answerReviewCard).toHaveBeenCalledWith({ cardId: 51, rating: 'good', reps: 2, typed: ['dem Manne'], wordId: 112 })
  })
})

describe('a wrong answer', () => {
  test('shows the right one and what was typed, recorded already; the next card starts empty', async () => {
    checkFormCard.mockResolvedValue({ forms: [{ accepted: ['der Frau'], right: false }], status: 'wrong' })
    await startWith([card(), { ...card(), id: 52 }])
    answer('die Frau')

    const shown = await screen.findByTestId('review-answer')
    expect(shown).toHaveTextContent('Not right yet. The card is recorded as Again and comes back soon.')
    expect(within(shown).getByText('der Frau')).toBeInTheDocument()
    expect(shown).toHaveTextContent('You wrote: die Frau')
    expect(screen.queryByRole('button', { name: 'Good' })).toBeNull()

    fireEvent.keyDown(window, { code: 'Space', key: ' ' })
    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    expect(field()).toHaveValue('')
    expect(answerReviewCard).not.toHaveBeenCalled()
  })
})
