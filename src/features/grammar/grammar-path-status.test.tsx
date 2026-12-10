import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import type { GrammarDoneFormState } from '@/features/learning/grammar-done-form-state'
import { render, screen, within } from '@/test/render'
import type { GrammarPathTopicViewModel } from './grammar-path-view'

const { setGrammarTopicDone } = vi.hoisted(() => ({ setGrammarTopicDone: vi.fn() }))
vi.mock('@/features/learning/grammar-path-actions', () => ({ recordExerciseResult: vi.fn(), setGrammarTopicDone }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const { actionState } = vi.hoisted(() => ({ actionState: { current: null as GrammarDoneFormState | null } }))
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return {
    ...actual,
    useActionState: (_action: unknown, initial: GrammarDoneFormState) => [actionState.current ?? initial, vi.fn(), false],
  }
})

import { GrammarPathStatus } from './grammar-path-status'

const learner: GrammarPathTopicViewModel = {
  doneByExercises: false,
  lastResults: {},
  mark: 'ready',
  markedDone: false,
  progress: { answered: 3, exactGraded: 10, exactRight: 2, exercises: 12 },
  ready: true,
}

function renderStatus(
  path: GrammarPathTopicViewModel,
  { after = null as GrammarDoneFormState | null, locale = 'en' as 'bn' | 'en' } = {},
) {
  actionState.current = after
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <GrammarPathStatus path={path} slug="dative" />
    </NextIntlClientProvider>,
  )
}

describe('GrammarPathStatus', () => {
  test("shows a learner's mark, why, their progress and a mark-done button", () => {
    renderStatus(learner)

    const section = screen.getByRole('region', { name: 'Your grammar path' })
    expect(section).toHaveTextContent('Ready')
    expect(section).toHaveTextContent('at least 10 of this topic')
    expect(section).toHaveTextContent('3 of 12 exercises answered · 2 of 10 graded exercises right')
    const button = screen.getByRole('button', { name: 'Mark as done' })
    expect(button).toHaveAttribute('value', 'true')
    expect(button.closest('form')?.querySelector('input[name="slug"]')).toHaveValue('dative')
  })

  test('a topic the learner marked done offers to mark it not done', () => {
    renderStatus({ ...learner, mark: 'done', markedDone: true })

    expect(screen.getByText('You marked this topic done.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as not done' })).toHaveAttribute('value', 'false')
  })

  test('a topic done by its exercises says so, with no button', () => {
    renderStatus({ ...learner, doneByExercises: true, mark: 'done' })

    expect(screen.getByText(/You answered every exercise and got at least 80%/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test('a visitor sees the mark, no progress and no button', () => {
    renderStatus({ ...learner, mark: 'not-yet', progress: null, ready: false })

    expect(screen.getByTestId('grammar-mark')).toHaveTextContent('Not yet')
    expect(screen.queryByText(/exercises answered/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test('the last save shows at once', () => {
    renderStatus(learner, { after: { status: 'done' } })
    expect(screen.getByTestId('grammar-mark')).toHaveTextContent('Done')
    expect(screen.getByRole('button', { name: 'Mark as not done' })).toBeInTheDocument()
  })

  test('marking a not-yet topic not done again shows it not yet', () => {
    renderStatus({ ...learner, mark: 'done', markedDone: true, ready: false }, { after: { status: 'not-done' } })
    expect(screen.getByTestId('grammar-mark')).toHaveTextContent('Not yet')
  })

  test('a failed save says so', () => {
    renderStatus(learner, { after: { status: 'error' } })
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't save")
  })

  test('a learner whose session ended is asked to sign in, then mark it again', () => {
    renderStatus(learner, { after: { status: 'visitor' } })

    const alert = screen.getByTestId('grammar-done-signed-out')
    expect(alert).toHaveTextContent("You seem to be signed out, so this wasn't saved. Sign in, then try again.")
    expect(within(alert).getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('button', { name: 'Mark as done' })).toBeInTheDocument()
  })

  test('a learner whose session ended is asked to sign in, in Bangla', () => {
    renderStatus(learner, { after: { status: 'visitor' }, locale: 'bn' })

    expect(screen.getByTestId('grammar-done-signed-out')).toHaveTextContent('মনে হচ্ছে আপনি সাইন আউট হয়ে গেছেন')
    expect(screen.getByRole('link', { name: /সাইন ইন করুন/ })).toBeInTheDocument()
  })

  test('in Bangla', () => {
    renderStatus(learner, { locale: 'bn' })

    expect(screen.getByRole('region', { name: 'আপনার ব্যাকরণ পথ' })).toHaveTextContent('প্রস্তুত')
    expect(screen.getByRole('button', { name: 'সম্পন্ন হিসেবে চিহ্নিত করুন' })).toBeInTheDocument()
  })
})
