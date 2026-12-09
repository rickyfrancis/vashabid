import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import type { VocabularyFormState } from './vocabulary-form-state'
import type { VocabularyStatus } from './vocabulary-service'

const { addToVocabulary } = vi.hoisted(() => ({ addToVocabulary: vi.fn() }))

vi.mock('./vocabulary-actions', () => ({ addToVocabulary }))

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const { actionState } = vi.hoisted(() => ({
  actionState: { current: null as VocabularyFormState | null },
}))

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return {
    ...actual,
    useActionState: (_action: unknown, initial: VocabularyFormState) => [
      actionState.current ?? initial,
      vi.fn(),
      false,
    ],
  }
})

import { VocabularyControls } from './vocabulary-controls'

function renderControls(
  status: VocabularyStatus,
  {
    after = null as VocabularyFormState | null,
    locale = 'en' as 'bn' | 'en',
  } = {},
) {
  actionState.current = after
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <VocabularyControls slug="das-brot" status={status} />
    </NextIntlClientProvider>,
  )
}

describe('VocabularyControls', () => {
  test('offers a word not yet in the vocabulary to add, or to mark as known', () => {
    renderControls('not-in-vocabulary')

    const add = screen.getByRole('button', { name: 'Add to my vocabulary' })
    const know = screen.getByRole('button', { name: 'I know this word' })
    expect(add).toHaveAttribute('name', 'known')
    expect(add).toHaveAttribute('value', 'false')
    expect(know).toHaveAttribute('value', 'true')
    expect(screen.getByDisplayValue('das-brot')).toHaveAttribute('name', 'slug')
  })

  test('a word the learner is learning can still be marked as known', () => {
    renderControls('learning')

    expect(screen.getByTestId('vocabulary-status')).toHaveTextContent('In your vocabulary')
    expect(screen.queryByRole('button', { name: 'Add to my vocabulary' })).toBeNull()
    expect(screen.getByRole('button', { name: 'I know this word' })).toBeInTheDocument()
  })

  test('a known word needs nothing more', () => {
    renderControls('known')

    expect(screen.getByTestId('vocabulary-status')).toHaveTextContent('You know this word')
    expect(screen.queryByRole('button')).toBeNull()
  })

  test('shows the result of the last save', () => {
    renderControls('not-in-vocabulary', { after: { status: 'learning' } })

    expect(screen.getByTestId('vocabulary-status')).toHaveTextContent('In your vocabulary')
  })

  test('says so when the save failed', () => {
    renderControls('not-in-vocabulary', { after: { status: 'error' } })

    expect(screen.getByRole('alert')).toHaveTextContent('could not be added')
    expect(screen.getByRole('button', { name: 'Add to my vocabulary' })).toBeInTheDocument()
  })

  test('asks a visitor to sign up, with nothing locked', () => {
    renderControls('visitor')

    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
    expect(screen.queryByRole('button')).toBeNull()
  })

  test('speaks Bangla', () => {
    renderControls('not-in-vocabulary', { locale: 'bn' })

    expect(screen.getByRole('button', { name: 'আমার শব্দভান্ডারে যোগ করুন' })).toBeInTheDocument()
  })
})
