import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { fireEvent, render, screen, waitFor, within } from '@/test/render'
import type { RetiredWordView } from './retired-words-service'
import type { ReviewCardView } from './review-view-model'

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

import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { ReviewPageContent } from './review-screen'

const mann: ReviewCardView = {
  cardType: 'meaning',
  example: {
    english: 'He is a clever man.',
    german: 'Er ist ein kluger Mann.',
    segments: [
      { headword: 'er', slug: 'er', text: 'Er' },
      { text: ' ' },
      { headword: 'sein', slug: 'sein', text: 'ist' },
      { text: ' ein kluger ' },
      { current: true, text: 'Mann' },
      { text: '.' },
    ],
  },
  headword: 'der Mann',
  id: 11,
  meanings: ['man, male human being', 'husband'],
  reps: 0,
  slug: 'der-mann',
  wordId: 40,
}
const mannGender: ReviewCardView = {
  cardType: 'gender-and-plural',
  gender: 'der Mann',
  id: 12,
  lemma: 'Mann',
  plural: 'die Männer',
  reps: 3,
  slug: 'der-mann',
  wordId: 40,
}
const gehen: ReviewCardView = {
  cardType: 'principal-parts',
  id: 13,
  infinitive: 'gehen',
  partizip2: 'ist gegangen',
  praeteritum: 'ging',
  present3sg: 'geht',
  reps: 1,
  slug: 'gehen',
  wordId: 41,
}

function renderPage(
  preview: { dueCards: number; newWords: number } | null = { dueCards: 2, newWords: 1 },
  locale: 'bn' | 'en' = 'en',
  retiredWords: RetiredWordView[] = [],
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      {inDesign(<ReviewPageContent preview={preview} retiredWords={retiredWords} />)}
    </NextIntlClientProvider>,
  )
}

describeBothDesigns('retired words on the review page (#41)', () => {
  test("a learner with retired words sees the notice above the review", () => {
    renderPage({ dueCards: 0, newWords: 0 }, 'en', [{ headword: 'oh weh', successor: null, wordId: 301 }])

    expect(screen.getByRole('region', { name: 'Retired words' })).toBeInTheDocument()
    expect(screen.getByText('oh weh')).toHaveAttribute('lang', 'de')
  })

  test('none without retired words', () => {
    renderPage()

    expect(screen.queryByRole('region', { name: 'Retired words' })).not.toBeInTheDocument()
  })
})

async function startWith(cards: ReviewCardView[]) {
  startReview.mockResolvedValueOnce({ cards, status: 'started' })
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
  await screen.findByText(`Card 1 of ${cards.length}`)
}

beforeEach(() => {
  answerReviewCard.mockReset()
  startReview.mockReset()
  answerReviewCard.mockResolvedValue({ status: 'answered' })
})

describeBothDesigns('the review page', () => {
  test('asks a visitor to sign up; nothing to review without an account', () => {
    renderPage(null)

    expect(screen.getByRole('heading', { name: 'Review needs an account' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
    expect(screen.queryByRole('button', { name: 'Start review' })).not.toBeInTheDocument()
  })

  test('shows what waits, and starts', () => {
    renderPage({ dueCards: 2, newWords: 1 })

    expect(screen.getByTestId('review-preview')).toHaveTextContent('2 cards due · 1 new word today')
    expect(screen.getByRole('button', { name: 'Start review' })).toBeInTheDocument()
  })

  test('says when there is nothing to review', () => {
    renderPage({ dueCards: 0, newWords: 0 })

    expect(screen.getByText(/Nothing to review right now/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start review' })).not.toBeInTheDocument()
  })

  test('a meaning card: the German headword and example first; the meanings and translation once shown', async () => {
    await startWith([mann, gehen])

    const card = screen.getByTestId('review-card')
    expect(within(card).getByText('What does it mean?')).toBeInTheDocument()
    expect(within(card).getByText('der Mann')).toHaveAttribute('lang', 'de')
    expect(
      within(card).getByText((_, node) => node?.tagName === 'P' && node.textContent === 'Er ist ein kluger Mann.'),
    ).toHaveAttribute('lang', 'de')
    expect(within(card).queryByText('husband')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Good' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))

    expect(within(card).getByText('husband')).toBeInTheDocument()
    expect(within(card).getByText('He is a clever man.')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Open the word page' })).toHaveAttribute('href', '/words/der-mann')
    for (const rating of ['Again', 'Hard', 'Good', 'Easy']) {
      expect(screen.getByRole('button', { name: rating })).toBeInTheDocument()
    }
  })

  test('a meaning card gives a Bangla reader the example’s Bangla (#43)', async () => {
    startReview.mockResolvedValueOnce({ cards: [{ ...mann, example: { ...mann.example!, banglaTranslation: 'তিনি চালাক।' } }], status: 'started' })
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SupportModeProvider initialMode="bn">{inDesign(<ReviewPageContent preview={{ dueCards: 1, newWords: 0 }} retiredWords={[]} />)}</SupportModeProvider>
      </NextIntlClientProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Show answer' }))

    expect(screen.getByText('তিনি চালাক।')).toHaveAttribute('lang', 'bn')
    expect(screen.queryByText('He is a clever man.')).not.toBeInTheDocument()
  })

  test('rating a card saves the answer with the card as it was shown, then moves on', async () => {
    await startWith([mann, gehen])

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))

    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    expect(answerReviewCard).toHaveBeenCalledWith({ cardId: 11, rating: 'good', reps: 0, wordId: 40 })
  })

  test('a gender-and-plural card and a principal-parts card', async () => {
    await startWith([mannGender, gehen])

    let card = screen.getByTestId('review-card')
    expect(within(card).getByText('Article and plural?')).toBeInTheDocument()
    expect(within(card).getByText('Mann')).toHaveAttribute('lang', 'de')
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    expect(within(card).getByText('der Mann')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('die Männer')).toHaveAttribute('lang', 'de')
    fireEvent.click(screen.getByRole('button', { name: 'Hard' }))

    await screen.findByText('Card 2 of 2')
    card = screen.getByTestId('review-card')
    expect(within(card).getByText('Principal parts?')).toBeInTheDocument()
    expect(within(card).getByText('gehen')).toHaveAttribute('lang', 'de')
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    for (const form of ['geht', 'ging', 'ist gegangen']) {
      expect(within(card).getByText(form)).toHaveAttribute('lang', 'de')
    }
  })

  test('asks only the gender of a noun without a plural', async () => {
    await startWith([{ ...mannGender, plural: null }])

    expect(screen.getByText('Which article?')).toBeInTheDocument()
  })

  test("a meaning card's example links its words to their word pages, the card's own word marked; one tab stop", async () => {
    await startWith([mann, gehen])

    const sentence = within(screen.getByTestId('review-card')).getByText(
      (_, node) => node?.tagName === 'P' && node.textContent === 'Er ist ein kluger Mann.',
    )
    const links = within(sentence).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href'), link.tabIndex])).toEqual([
      ['Er', '/words/er', 0],
      ['ist', '/words/sein', -1],
    ])
    expect(within(sentence).getByText('Mann').tagName).toBe('STRONG')
    expect(links[0]).toHaveAccessibleDescription(
      'Each word links to its word page. Use the left and right arrow keys to move between the words of a sentence.',
    )
  })

  test('works from the keyboard: Space shows the answer, 1–4 rate it', async () => {
    await startWith([mann, gehen])
    // The keys work once the card has taken focus: its effects have run.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show answer' })).toHaveFocus())

    fireEvent.keyDown(window, { code: 'Space', key: ' ' })
    expect(screen.getByText('husband')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: '4' })

    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    expect(answerReviewCard).toHaveBeenCalledWith({ cardId: 11, rating: 'easy', reps: 0, wordId: 40 })
  })

  test('keeps the card when the answer could not be saved', async () => {
    answerReviewCard.mockResolvedValueOnce({ status: 'error' })
    await startWith([mann, gehen])

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your answer could not be saved. Please try again.')
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
  })

  test.each([
    ['the action', () => answerReviewCard.mockResolvedValueOnce({ status: 'visitor' })],
    ['a site for members only', () => answerReviewCard.mockRejectedValueOnce(new Error('session-ended'))],
  ])('keeps the card and offers signing in when the session has ended, as %s says', async (_who, refuse) => {
    refuse()
    await startWith([mann, gehen])
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your session has ended')
    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute('target', '_blank')
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))
    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('says so too when the review could not start because the session has ended', async () => {
    startReview.mockRejectedValueOnce(new Error('session-ended'))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your session has ended')
  })

  test('after a failed save the answer stays shown and the learner can rate the same card again', async () => {
    answerReviewCard.mockResolvedValueOnce({ status: 'error' })
    await startWith([mann, gehen])

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))
    await screen.findByRole('alert')

    expect(screen.getByTestId('review-answer')).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: 'Good' })
    expect(retry).toBeEnabled()
    fireEvent.click(retry)

    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(answerReviewCard.mock.calls).toEqual([
      [{ cardId: 11, rating: 'good', reps: 0, wordId: 40 }],
      [{ cardId: 11, rating: 'good', reps: 0, wordId: 40 }],
    ])
  })

  test('an answer saved before (a second tab) moves on as well', async () => {
    answerReviewCard.mockResolvedValueOnce({ status: 'already-answered' })
    await startWith([mann, gehen])

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))

    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
  })

  test('ends with a summary of the answers', async () => {
    await startWith([mann, gehen])

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Again' }))
    await screen.findByText('Card 2 of 2')
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))

    expect(await screen.findByRole('heading', { name: 'Session complete' })).toBeInTheDocument()
    expect(screen.getByText('You answered 2 cards.')).toBeInTheDocument()
    expect(screen.getByTestId('review-summary-ratings')).toHaveTextContent('Again 1 · Hard 0 · Good 1 · Easy 0')
  })

  test('says so when the review could not start', async () => {
    startReview.mockResolvedValueOnce({ status: 'error' })
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Start review' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The review could not start.'))
  })

  test('speaks Bangla', () => {
    renderPage({ dueCards: 1, newWords: 0 }, 'bn')

    expect(screen.getByRole('button', { name: 'রিভিউ শুরু করুন' })).toBeInTheDocument()
  })
})

describeBothDesigns('the player around the word cards', () => {
  test('in the player the bar says which card it is, below the one title', async () => {
    await startWith([mann, gehen])
    expect(screen.queryByRole('progressbar', { name: 'Card 1 of 2' })?.getAttribute('aria-valuenow') ?? null).toBe(isPlayer() ? '1' : null)
    // One title: the bar's in the player, the page's own today.
    expect(screen.queryAllByRole('heading', { name: enMessages.Review.title })).toHaveLength(isPlayer() ? 0 : 1)
  })

  test('which card it is is seen once: in the player the line on the page is only for screen readers', async () => {
    await startWith([mann, gehen])
    expect(screen.getByText('Card 1 of 2').classList.contains('sr-only')).toBe(isPlayer())
  })
})
