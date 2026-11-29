import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { defaultLearningSetup } from './options'
import type { LearningOptionsFormState } from './types'

const { saveLearningOptions } = vi.hoisted(() => ({ saveLearningOptions: vi.fn() }))

vi.mock('./actions', () => ({ saveLearningOptions }))

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const { actionState } = vi.hoisted(() => ({
  actionState: { current: { status: 'idle' } as LearningOptionsFormState },
}))

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return {
    ...actual,
    useActionState: () => [actionState.current, vi.fn(), false],
  }
})

import { LearningOptionsForm } from './learning-options-form'

function renderForm({
  signedIn = true,
  state = { status: 'idle' } as LearningOptionsFormState,
} = {}) {
  actionState.current = state
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <LearningOptionsForm
        batches={[1, 2]}
        dailyNewWordLimit={signedIn ? 35 : undefined}
        setup={defaultLearningSetup}
        signedIn={signedIn}
      />
    </NextIntlClientProvider>,
  )
}

describe('LearningOptionsForm', () => {
  test("shows a learner's daily new-word limit; a visitor has none", () => {
    const { unmount } = renderForm()

    const limit = screen.getByRole('spinbutton', { name: 'Daily new words' })
    expect(limit).toHaveValue(35)
    expect(limit).toHaveAttribute('min', '1')
    expect(limit).toHaveAttribute('max', '200')
    unmount()

    renderForm({ signedIn: false })
    expect(screen.queryByRole('spinbutton', { name: 'Daily new words' })).toBeNull()
  })

  test("shows each option as stored and the learner's starting batch", () => {
    renderForm()

    expect(screen.getByRole('checkbox', { name: /^Batch path/ })).not.toBeChecked()
    expect(screen.getByRole('combobox', { name: 'Starting batch' })).toHaveValue('1')
    expect(screen.getByRole('button', { name: 'Save learning options' })).toBeInTheDocument()
    expect(screen.queryByTestId('learning-options-visitor-note')).toBeNull()
  })

  test('tells a visitor the options stay in this browser and carry over on signup', () => {
    renderForm({ signedIn: false })

    expect(screen.getByTestId('learning-options-visitor-note')).toHaveTextContent(
      'kept in this browser',
    )
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
    expect(screen.getByRole('combobox', { name: 'Current batch' })).toBeInTheDocument()
  })

  test('confirms a save', () => {
    renderForm({ state: { setup: defaultLearningSetup, status: 'saved' } })

    expect(screen.getByRole('status')).toHaveTextContent('Your learning options are saved.')
  })

  test('reports a refused save', () => {
    renderForm({ state: { status: 'invalid' } })

    expect(screen.getByRole('alert')).toHaveTextContent('could not be saved')
  })
})
