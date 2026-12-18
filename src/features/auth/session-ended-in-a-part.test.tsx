import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import en from '../../../messages/en.json'
import { ConfirmAddressReminder } from '@/features/account-links/confirm-address-reminder'
import { VocabularyControls } from '@/features/learning/vocabulary-controls'
import { act, fireEvent, render, screen } from '@/test/render'
import { SessionEndBoundary } from './session-end-boundary'

const { addToVocabulary, sendConfirmationAgain } = vi.hoisted(() => ({ addToVocabulary: vi.fn(), sendConfirmationAgain: vi.fn() }))
vi.mock('@/features/learning/vocabulary-actions', () => ({ addToVocabulary }))
vi.mock('@/features/account-links/actions', () => ({ sendConfirmationAgain }))

/** The page as the layout has it: a boundary for the whole page, around a part and the rest. */
function page(part: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SessionEndBoundary>
        {part}
        <p>The rest of the page</p>
      </SessionEndBoundary>
    </NextIntlClientProvider>,
  )
}

describe('an action refused because the session has ended', () => {
  test.each([
    ['sending the confirmation again', sendConfirmationAgain, <ConfirmAddressReminder email="learner@example.com" key="reminder" />, 'Send the link again'],
    ['adding a word to the vocabulary', addToVocabulary, <VocabularyControls key="controls" slug="das-brot" status="not-in-vocabulary" />, 'Add to my vocabulary'],
  ])('%s says so where it was, and leaves the rest of the page', async (_what, action, part, button) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    action.mockRejectedValueOnce(new Error('session-ended'))
    page(part)

    await act(async () => fireEvent.click(screen.getByRole('button', { name: button })))

    expect(await screen.findByTestId('session-ended-here')).toHaveTextContent('Your session has ended, so this was not saved.')
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')
    expect(screen.getByText('The rest of the page')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your session has ended' })).toBeNull()
  })
})
