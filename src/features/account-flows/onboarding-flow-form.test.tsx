import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { render, screen } from '@/test/render'

vi.mock('@/features/auth/actions', () => ({ submitOnboarding: vi.fn() }))
vi.mock('@/features/learning-options/learning-options-fields', () => ({ LearningOptionsFields: () => <div data-testid="options" /> }))

const { actionState } = vi.hoisted(() => ({ actionState: { current: { status: 'idle' } as unknown } }))
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return { ...actual, useActionState: () => [actionState.current, vi.fn(), false] }
})

import { OnboardingFlowForm } from './onboarding-flow-form'

function show(state: unknown = { status: 'idle' }, locale: 'bn' | 'en' = 'en') {
  actionState.current = state
  return render(
    <NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>
      <OnboardingFlowForm batches={[1, 2]} defaults={{ learningGoal: 'exam' }} />
    </NextIntlClientProvider>,
  )
}

describe('OnboardingFlowForm', () => {
  test('asks the same questions with labelled controls', () => {
    show()
    expect((screen.getByLabelText('Why are you learning German?') as HTMLSelectElement).value).toBe('exam')
    expect(screen.getByLabelText('How long do you want to study each day?')).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: 'Explain things to me in' })).toBeTruthy()
    expect(screen.getByTestId('onboarding-submit').textContent).toBe('Save and start learning')
  })

  test('a refused second language is summed up and linked', () => {
    show({ fieldErrors: { secondarySupportLanguage: 'errorSecondaryLanguageDuplicate' }, status: 'invalid' })
    const link = screen.getByRole('link', { name: 'Choose a different second language, or leave it blank.' })
    expect(document.querySelector(link.getAttribute('href')!)).not.toBeNull()
  })

  test('lists every field error in the summary', () => {
    show({ fieldErrors: { germanLevel: 'errorSubmissionInvalid', learningGoal: 'errorSubmissionInvalid' }, status: 'invalid' })
    const links = screen.getAllByRole('link', { name: 'That value is not valid. Please reload the page and try again.' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(document.getElementById(link.getAttribute('href')!.slice(1))).not.toBeNull()
  })

  test.each([
    ['primarySupportLanguage', 'Explain things to me in'],
    ['secondarySupportLanguage', 'Also show a second language'],
    ['germanLevel', 'Your German level right now'],
  ])('the group of %s carries its error', (field, name) => {
    show({ fieldErrors: { [field]: 'errorSubmissionInvalid' }, status: 'invalid' })
    const group = screen.getByRole('radiogroup', { name })
    expect(group.getAttribute('aria-invalid')).toBe('true')
    const described = group.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent)
    expect(described).toContain('That value is not valid. Please reload the page and try again.')
    const href = screen.getByRole('link', { name: 'That value is not valid. Please reload the page and try again.' }).getAttribute('href')!
    const target = document.getElementById(href.slice(1))!
    expect(target.contains(group)).toBe(true)
    // That group's own place, not the whole form.
    expect(target.querySelectorAll('[role="radiogroup"]')).toHaveLength(1)
  })

  test('the learning options carry their error', () => {
    show({ fieldErrors: { learning: 'errorSubmissionInvalid' }, status: 'invalid' })
    const group = screen.getByTestId('options').closest('[role="group"]')!
    // A plain group cannot be marked invalid; its error is tied to it.
    expect(document.getElementById(group.getAttribute('aria-describedby')!)?.textContent).toContain('not valid')
  })

  test('an error without a field of its own points at the form', () => {
    show({ fieldErrors: { uiLocale: 'errorSubmissionInvalid' }, status: 'invalid' })
    const href = screen.getByRole('link', { name: 'That value is not valid. Please reload the page and try again.' }).getAttribute('href')!
    expect(document.getElementById(href.slice(1))).toBe(screen.getByTestId('onboarding-form'))
  })

  test('a signed-out answer is a notice', () => {
    show({ status: 'unauthenticated' })
    expect(screen.getByTestId('onboarding-error')).toBeTruthy()
  })

  test('Bangla', () => {
    show({ status: 'idle' }, 'bn')
    expect(screen.getByTestId('onboarding-submit').textContent).toBe(bn.Onboarding.submit)
  })
})
