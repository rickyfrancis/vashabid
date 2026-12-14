import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen } from '@/test/render'
import { defaultLearningSetup } from './options'
import { defaultReviewCardOptions, type ReviewCardOptions } from './review-card-options'

vi.mock('./actions', () => ({ saveLearningOptions: vi.fn() }))

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { LearningOptionsForm } from './learning-options-form'

function renderForm({
  locale = 'en' as 'bn' | 'en',
  reviewCards = defaultReviewCardOptions as ReviewCardOptions | undefined,
  signedIn = true,
} = {}) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <LearningOptionsForm
        batches={[1]}
        dailyNewWordLimit={signedIn ? 20 : undefined}
        reviewCards={signedIn ? reviewCards : undefined}
        setup={defaultLearningSetup}
        signedIn={signedIn}
      />
    </NextIntlClientProvider>,
  )
}

describe('the review card options (#88)', () => {
  test('a learner sees both, off by default, each with its description; option 1 says it is harder', () => {
    renderForm()

    const shared = screen.getByRole('checkbox', { name: /Shared-sentence cards/ })
    const collocations = screen.getByRole('checkbox', { name: /Collocation cards/ })
    expect(shared).not.toBeChecked()
    expect(collocations).not.toBeChecked()
    expect(shared).toHaveAccessibleDescription(/two words you are still learning/)
    expect(shared).toHaveAccessibleDescription(/harder/)
    expect(collocations).toHaveAccessibleDescription(/words that go together/)
    expect(collocations).toHaveAccessibleDescription(/at most half of your daily new words/)
    expect(screen.getByRole('spinbutton', { name: 'New collocation cards a day' })).toHaveAccessibleDescription(
      /at most half of your daily new words/,
    )
  })

  test('the daily cap of new collocation cards is enabled only while collocation cards are on', () => {
    renderForm({ reviewCards: { ...defaultReviewCardOptions, dailyNewCollocationCardLimit: 8 } })

    const cap = screen.getByRole('spinbutton', { name: 'New collocation cards a day' })
    expect(cap).toHaveValue(8)
    expect(cap).toHaveAttribute('min', '1')
    expect(cap).toHaveAttribute('max', '50')
    expect(cap).toBeDisabled()

    fireEvent.click(screen.getByRole('checkbox', { name: /Collocation cards/ }))
    expect(cap).toBeEnabled()
  })

  test("a learner's stored options are checked", () => {
    renderForm({ reviewCards: { collocationCards: true, dailyNewCollocationCardLimit: 5, sharedSentenceCards: true } })

    expect(screen.getByRole('checkbox', { name: /Shared-sentence cards/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Collocation cards/ })).toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'New collocation cards a day' })).toBeEnabled()
  })

  test('a visitor has no review, so neither option', () => {
    renderForm({ signedIn: false })

    expect(screen.queryByRole('checkbox', { name: /Shared-sentence cards/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /Collocation cards/ })).toBeNull()
  })

  test('in Bangla', () => {
    renderForm({ locale: 'bn' })

    expect(screen.getByTestId('review-card-option-sharedSentenceCards')).toHaveAccessibleDescription(
      bnMessages.LearningOptions.option_sharedSentenceCards_description,
    )
    expect(screen.getByTestId('review-card-option-collocationCards')).toHaveAccessibleName(
      new RegExp(`^${bnMessages.LearningOptions.option_collocationCards}`),
    )
  })
})
