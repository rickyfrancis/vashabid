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

function renderForm(reviewCards: ReviewCardOptions | undefined, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <LearningOptionsForm
        batches={[1]}
        dailyNewWordLimit={reviewCards ? 20 : undefined}
        reviewCards={reviewCards}
        setup={defaultLearningSetup}
        signedIn={reviewCards !== undefined}
      />
    </NextIntlClientProvider>,
  )
}

describe('the form card option on the learning options page (#93)', () => {
  test('a learner sees it off, with its description; its daily limit is enabled only while it is on', () => {
    renderForm({ ...defaultReviewCardOptions, dailyNewFormCardLimit: 8, formCards: false })

    const option = screen.getByRole('checkbox', { name: /Form cards/ })
    const limit = screen.getByRole('spinbutton', { name: 'New form cards a day' })
    expect(option).not.toBeChecked()
    expect(option).toHaveAccessibleDescription(/du fährst, er fährt/)
    expect(limit).toHaveValue(8)
    expect(limit).toHaveAttribute('min', '1')
    expect(limit).toHaveAttribute('max', '50')
    expect(limit).toHaveAccessibleDescription(/at most half of your daily new words/)
    expect(limit).toBeDisabled()

    fireEvent.click(option)

    expect(limit).toBeEnabled()
    expect(screen.getByRole('spinbutton', { name: 'New collocation cards a day' })).toBeDisabled()
  })

  test('a stored option is checked', () => {
    renderForm({ ...defaultReviewCardOptions, dailyNewFormCardLimit: 5, formCards: true })

    expect(screen.getByRole('checkbox', { name: /Form cards/ })).toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'New form cards a day' })).toBeEnabled()
  })

  test('a visitor has no review, so no form cards', () => {
    renderForm(undefined)

    expect(screen.queryByRole('checkbox', { name: /Form cards/ })).toBeNull()
  })

  test('in Bangla', () => {
    renderForm(defaultReviewCardOptions, 'bn')

    const option = screen.getByTestId('review-card-option-formCards')
    expect(option).toHaveAccessibleName(/^রূপের কার্ড/)
    expect(option).toHaveAccessibleDescription(/du fährst, er fährt/)
  })
})
