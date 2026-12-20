// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ComponentType, ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'

vi.mock('@/features/i18n/navigation', () => ({ usePathname: () => '/words' }))

import { FrameBody } from '@/components/frame/shell-mode'

const loadings = Object.entries(import.meta.glob<{ default: ComponentType }>('../../../app/**/loading.tsx', { eager: true }))

const show = (ui: ReactNode, framed: boolean) =>
  render(<NextIntlClientProvider locale="en" messages={messages}>{framed ? <FrameBody signedOut={false}>{ui}</FrameBody> : ui}</NextIntlClientProvider>)

afterEach(cleanup)

/** Every route's loading state (#184): the frame's own skeleton inside the new frame, today's without it. */
describe('the loading states of the routes', () => {
  it('finds them', () => expect(loadings.length).toBeGreaterThan(50))

  it.each(loadings)('%s uses the frame’s skeleton inside the frame', (_, { default: Loading }) => {
    const { container } = show(<Loading />, true)
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument()
    expect(container.querySelector('.ds-skeleton')).not.toBeNull()
    expect(container.querySelector('.animate-pulse')).toBeNull()
  })

  it.each(loadings)('%s keeps today’s skeleton without the frame', (_, { default: Loading }) => {
    const { container } = show(<Loading />, false)
    expect(container.querySelector('.animate-pulse')).not.toBeNull()
    expect(container.querySelector('.ds-skeleton')).toBeNull()
  })
})
