import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { ReviewCardOptionsFields } from './review-card-options-fields'
import { defaultReviewCardOptions } from './review-card-options'

vi.mock('./actions', () => ({}))

// Adjective endings (#95) come with the form card option too: it says so.

describe('the form card option', () => {
  test.each([
    ['en', enMessages, /Form cards/, /ending of an adjective, such as mit einer guten Frau/],
    ['bn', bnMessages, /রূপের কার্ড/, /বিশেষণের বিভক্তি, যেমন mit einer guten Frau/],
  ] as const)('tells of the adjective endings too (%s)', (locale, messages, name, description) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <ReviewCardOptionsFields defaults={defaultReviewCardOptions} />
      </NextIntlClientProvider>,
    )

    expect(screen.getByRole('checkbox', { name })).toHaveAccessibleDescription(description)
  })
})
