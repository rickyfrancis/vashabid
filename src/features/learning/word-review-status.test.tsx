import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import type { ReviewStatusView } from './vocabulary-service'
import { WordReviewStatus } from './word-review-status'

function renderStatus(status: null | ReviewStatusView, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages} timeZone="UTC">
      <WordReviewStatus status={status} />
    </NextIntlClientProvider>,
  )
}

const shown = () => screen.getByRole('group').textContent

describe('WordReviewStatus', () => {
  test('says that a word not yet reviewed is waiting to be learnt', () => {
    renderStatus({ kind: 'waiting' })

    expect(screen.getByRole('group', { name: 'Review status' })).toHaveTextContent('Waiting to be learnt')
  })

  test.each([
    [{ next: { when: 'now' }, stage: 'learning' }, 'Stage: learningNext review: due now'],
    [{ next: { when: 'today' }, stage: 'learning' }, 'Stage: learningNext review: today'],
    [{ next: { when: 'tomorrow' }, stage: 'learnt' }, 'Stage: learntNext review: tomorrow'],
    // Midnight in Berlin on 1 December is still 30 November in UTC.
    [{ next: { at: '2026-11-30T23:00:00.000Z', when: 'date' }, stage: 'learnt' }, 'Stage: learntNext review: Dec 1, 2026'],
    [{ next: null, stage: 'learning' }, 'Stage: learning'],
  ] as const)('says the learning stage and when the word comes up next: %j', (status, text) => {
    renderStatus({ kind: 'scheduled', ...status })

    expect(shown()).toBe(text)
  })

  test('shows nothing when there is nothing to say', () => {
    const { container } = renderStatus(null)

    expect(container).toBeEmptyDOMElement()
  })

  test('speaks Bangla, with Bangla dates', () => {
    renderStatus({ kind: 'scheduled', next: { at: '2026-12-05T08:00:00.000Z', when: 'date' }, stage: 'learnt' }, 'bn')

    expect(screen.getByRole('group', { name: 'রিভিউয়ের অবস্থা' })).toHaveTextContent('পর্যায়: শেখা হয়েছে')
    expect(shown()).toContain('পরের রিভিউ: ৫ ডিসে, ২০২৬')
  })
})
