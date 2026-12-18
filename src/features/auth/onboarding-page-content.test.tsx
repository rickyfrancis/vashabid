import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import en from '../../../messages/en.json'
import { recommendedLearningSetup } from '@/features/learning-options/options'
import { render, screen } from '@/test/render'
import type { Session } from './types'

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'en'; namespace: 'Onboarding' }) => createTranslator({ locale, messages: en, namespace }),
}))
vi.mock('./actions', () => ({ submitOnboarding: vi.fn() }))

import { OnboardingPageContent } from './onboarding-page-content'

/** A signed-in account, with these features and the goal its profile holds, if any. */
function sessionWith(features: string[], learningGoal?: string): Session {
  return {
    profile: learningGoal ? { learningGoal } : null,
    user: { accountStatus: 'active', features },
  } as unknown as Session
}

async function goalShown(session: Session) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {await OnboardingPageContent({ batches: [1], learning: recommendedLearningSetup, locale: 'en', session })}
    </NextIntlClientProvider>,
  )
  return (screen.getByRole('combobox', { name: 'Why are you learning German?' }) as HTMLSelectElement).value
}

describe('the goal onboarding starts with', () => {
  test('is passing an exam for an account with the exam feature', async () => {
    expect(await goalShown(sessionWith(['exam']))).toBe('exam')
  })

  test('is the stored one for an account that comes back, also with the exam feature', async () => {
    expect(await goalShown(sessionWith(['exam'], 'work'))).toBe('work')
  })

  test('is travel for an account without the exam feature', async () => {
    expect(await goalShown(sessionWith([]))).toBe('travel')
  })
})
