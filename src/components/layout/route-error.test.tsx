// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'

vi.mock('@/features/i18n/navigation', () => ({ usePathname: () => '/words' }))

import { FrameBody } from '@/components/frame/shell-mode'

import ErrorPage from '../../../app/(frontend)/[locale]/error'

const error = new Error('something went wrong')
const reset = vi.fn()

const show = (framed: boolean) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {framed ? (
        <FrameBody signedOut={false}>
          <ErrorPage error={error} reset={reset} />
        </FrameBody>
      ) : (
        <ErrorPage error={error} reset={reset} />
      )}
    </NextIntlClientProvider>,
  )

afterEach(cleanup)

describe('the route error page', () => {
  it('inside FrameBody shows the frame’s empty state with a heading, retry button, and no raised surface', () => {
    const { container } = show(true)
    const alert = screen.getByRole('alert')
    expect(alert.querySelector('h1, h2, h3, h4, h5, h6')?.textContent).toBe(messages.Errors.genericTitle)
    expect(container.querySelector('.ds-empty')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: messages.Common.retry }))
    expect(reset).toHaveBeenCalled()
    expect(container.querySelector('.bg-surface-raised')).toBeNull()
  })

  it('outside FrameBody has no ds-empty but still shows the retry button', () => {
    const { container } = show(false)
    expect(container.querySelector('.ds-empty')).toBeNull()
    expect(screen.getByRole('button', { name: messages.Common.retry })).toBeInTheDocument()
  })
})
