import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { ReviewCardOptionsFields } from './review-card-options-fields'
import { defaultReviewCardOptions } from './review-card-options'

vi.mock('./actions', () => ({}))

// Pattern cards (#94) come with the form card option: it says so.

describe('the form card option', () => {
  test.each([
    ['en', enMessages, /Form cards/, /fährst.*mit der Frau.*from your vocabulary/],
    ['bn', bnMessages, /রূপের কার্ড/, /fährst.*আর্টিকেল.*mit der Frau/],
  ] as const)('tells of the article and noun in each case (%s)', (locale, messages, name, description) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <ReviewCardOptionsFields defaults={defaultReviewCardOptions} />
      </NextIntlClientProvider>,
    )

    expect(screen.getByRole('checkbox', { name })).toHaveAccessibleDescription(description)
  })
})
