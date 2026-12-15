import { NextIntlClientProvider } from 'next-intl'
import type { ReactElement } from 'react'

import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { render } from '@/test/render'
import type { GrammarExerciseViewModel } from './view-model'

/** Renders an exercise component with the UI text of a locale. */
export function renderExercise(ui: ReactElement, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      {ui}
    </NextIntlClientProvider>,
  )
}

export function exerciseOf(overrides: Partial<GrammarExerciseViewModel>): GrammarExerciseViewModel {
  return {
    answers: [{ accepted: ['den'] }],
    cefrLevel: null,
    credit: null,
    exerciseType: 'fill-in',
    grading: 'exact',
    hint: null,
    id: 1,
    instructions: null,
    options: [],
    prompt: 'Ich sehe ___ Wolf.',
    ...overrides,
  }
}
