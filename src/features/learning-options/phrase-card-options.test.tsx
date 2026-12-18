import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { defaultLearningSetup } from './options'
import { defaultExamCardOptions, defaultReviewCardOptions, examCardOptionsFromForm, profileExamCardOptions, type ReviewCardOptions } from './review-card-options'

vi.mock('./actions', () => ({ saveLearningOptions: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { LearningOptionsForm } from './learning-options-form'

describe('phrase card options (#147)', () => {
  test('5 new phrase cards a day and every purpose on, unless the profile says otherwise; anything invalid reads as the default', () => {
    expect(defaultExamCardOptions).toEqual({ dailyNewPhraseCardLimit: 5, purposesOff: [] })
    expect(profileExamCardOptions({})).toEqual(defaultExamCardOptions)
    expect(profileExamCardOptions({ dailyNewPhraseCardLimit: 8, phrasePurposesOff: ['complain', 'agree'] })).toEqual({
      dailyNewPhraseCardLimit: 8,
      purposesOff: ['complain', 'agree'],
    })
    expect(profileExamCardOptions({ dailyNewPhraseCardLimit: 0, phrasePurposesOff: ['grumble', 'agree'] as never })).toEqual({
      dailyNewPhraseCardLimit: 5,
      purposesOff: ['agree'],
    })
  })

  test('read from the settings form: the purposes that are checked are on, the others off; the limit from 1 to 50', () => {
    const form = new FormData()
    form.set('dailyNewPhraseCardLimit', '3')
    for (const purpose of ['open-letter', 'close-letter', 'complain', 'apologise', 'ask-information', 'ask-back', 'appointment', 'suggest', 'agree', 'disagree', 'refuse']) {
      form.append('phrasePurpose', purpose)
    }
    expect(examCardOptionsFromForm(form)).toEqual({ dailyNewPhraseCardLimit: 3, phrasePurposesOff: ['give-reason', 'describe-photo'] })

    form.set('dailyNewPhraseCardLimit', '51')
    expect(examCardOptionsFromForm(form)).toBeUndefined()
    form.set('dailyNewPhraseCardLimit', '5')
    form.append('phrasePurpose', 'grumble')
    expect(examCardOptionsFromForm(form)).toBeUndefined()
  })

  const renderForm = (reviewCards: ReviewCardOptions, locale: 'bn' | 'en' = 'en') =>
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
        <LearningOptionsForm batches={[1]} dailyNewWordLimit={20} reviewCards={reviewCards} setup={defaultLearningSetup} signedIn />
      </NextIntlClientProvider>,
    )

  test('the settings show them only to an account with the exam area: the limit and a box for each purpose', () => {
    renderForm({ ...defaultReviewCardOptions, exam: { dailyNewPhraseCardLimit: 4, purposesOff: ['refuse'] } })
    const group = screen.getByRole('group', { name: 'Phrase cards' })
    expect(within(group).getByRole('spinbutton', { name: 'New phrase cards a day' })).toHaveValue(4)
    expect(within(group).getAllByRole('checkbox')).toHaveLength(13)
    expect(within(group).getByRole('checkbox', { name: 'Make a suggestion' })).toBeChecked()
    expect(within(group).getByRole('checkbox', { name: 'Say no' })).not.toBeChecked()
    expect(within(group).getByRole('checkbox', { name: 'Say no' })).toHaveAttribute('value', 'refuse')
  })

  test('none without the exam area', () => {
    renderForm(defaultReviewCardOptions)
    expect(screen.queryByRole('group', { name: 'Phrase cards' })).not.toBeInTheDocument()
  })

  test('in Bangla', () => {
    renderForm({ ...defaultReviewCardOptions, exam: defaultExamCardOptions }, 'bn')
    const group = screen.getByRole('group', { name: 'বাক্যাংশ কার্ড' })
    expect(within(group).getByRole('checkbox', { name: 'অভিযোগ করুন' })).toBeChecked()
  })
})
