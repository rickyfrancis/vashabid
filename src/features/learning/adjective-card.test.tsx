import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, within } from '@/test/render'
import type { AdjectiveQuestion } from './adjective-patterns'
import type { PatternCardView, ReviewCardView } from './review-view-model'

// Pattern cards about adjective endings on the review screen (#95): the
// phrase with the adjective left out, one typed form, the server's verdict.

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

const card = (question: Partial<AdjectiveQuestion> = {}): PatternCardView => ({
  adjective: { headword: 'gut', id: 35, meanings: ['good', 'well'], slug: 'gut' },
  cardType: 'pattern',
  id: 61,
  meanings: ['woman', 'wife'],
  noun: 'die Frau',
  question: { adjective: 'gut', article: 'einer', declension: 'mixed', grammaticalCase: 'dative', introduction: 'mit', noun: 'Frau', plural: false, ...question },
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
  test('the phrase without the adjective, its basic form, the case and the article in words, in one focused German field', async () => {
    const shown = await startWith([card()])

    expect(shown).toHaveTextContent('Which form of the adjective?')
    expect(within(shown).getByTestId('pattern-question')).toHaveTextContent('mit einer ___ gap Frau (gut)')
    expect(shown).toHaveTextContent('Dativ, after the indefinite article')
    expect(field()).toHaveAccessibleName('Adjective')
    expect(field()).toHaveAttribute('lang', 'de')
    expect(field()).toHaveFocus()
    const described = field().getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent)
    expect(described.join(' ')).toMatch(/mit einer.*gap.*Frau.*gut.*Dativ, after the indefinite article/)
    // The gender and the words' English would help to guess; they come with the answer.
    expect(shown).not.toHaveTextContent(/die Frau|woman|good|guten/)
  })

  test.each([
    [{ article: 'der', declension: 'weak' }, 'mit der ___ gap Frau (gut)', 'Dativ, after the definite article'],
    [{ article: null, declension: 'strong' }, 'mit ___ gap Frau (gut)', 'Dativ, without an article'],
    [
      { article: 'die', declension: 'weak', grammaticalCase: 'nominative', introduction: 'das sind', noun: 'Frauen', plural: true },
      'das sind die ___ gap Frauen (gut)',
      'Nominativ plural, after the definite article',
    ],
    [{ article: 'keine', grammaticalCase: 'accusative', introduction: 'für', noun: 'Frauen', plural: true }, 'für keine ___ gap Frauen (gut)', 'Akkusativ plural, after kein'],
    [{ article: null, declension: 'strong', grammaticalCase: 'genitive', introduction: 'wegen', noun: 'Frauen', plural: true }, 'wegen ___ gap Frauen (gut)', 'Genitiv plural, without an article'],
  ] satisfies [Partial<AdjectiveQuestion>, string, string][])('%j', async (question, phrase, words) => {
    const shown = await startWith([card(question)])
    expect(within(shown).getByTestId('pattern-question')).toHaveTextContent(phrase)
    expect(shown).toHaveTextContent(words)
  })

  test('in Bangla', async () => {
    const shown = await startWith([card()], 'bn')

    expect(shown).toHaveTextContent('বিশেষণের কোন রূপ হবে?')
    expect(shown).toHaveTextContent('Dativ, অনির্দিষ্ট আর্টিকেলের পরে')
    expect(field()).toHaveAccessibleName('বিশেষণ')
  })
})

describe('the answer', () => {
  test('is sent with both words it was asked for, and shows both with their English and word pages', async () => {
    checkFormCard.mockResolvedValue({ forms: [{ accepted: ['guten'], right: true }], status: 'right' })
    await startWith([card()])
    answer('guten')

    const shown = await screen.findByTestId('review-answer')
    expect(checkFormCard).toHaveBeenCalledWith({ adjectiveId: 35, cardId: 61, reps: 2, typed: ['guten'], wordId: 112 })
    expect(shown).toHaveTextContent('That is right')
    expect(shown).toHaveTextContent('gut: good; well')
    expect(shown).toHaveTextContent('die Frau: woman; wife')
    expect(within(shown).getByRole('link', { name: 'gut' })).toHaveAttribute('href', '/words/gut')
    expect(within(shown).getByRole('link', { name: 'die Frau' })).toHaveAttribute('href', '/words/die-frau')

    fireEvent.keyDown(window, { key: '3' })
    await screen.findByTestId('review-summary')
    expect(answerReviewCard).toHaveBeenCalledWith({ adjectiveId: 35, cardId: 61, rating: 'good', reps: 2, typed: ['guten'], wordId: 112 })
  })

  test('wrong: the right form and what was typed', async () => {
    checkFormCard.mockResolvedValue({ forms: [{ accepted: ['guten'], right: false }], status: 'wrong' })
    await startWith([card()])
    answer('guter')

    const shown = await screen.findByTestId('review-answer')
    expect(shown).toHaveTextContent('Not right yet')
    expect(within(shown).getByText('guten')).toBeInTheDocument()
    expect(shown).toHaveTextContent('You wrote: guter')
  })
})
