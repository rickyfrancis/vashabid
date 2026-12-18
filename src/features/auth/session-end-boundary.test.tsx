import { NextIntlClientProvider } from 'next-intl'
import { Component, Fragment, useActionState } from 'react'
import { describe, expect, test, vi } from 'vitest'

import en from '../../../messages/en.json'
import { fireEvent, render, screen } from '@/test/render'
import { SessionEndBoundary } from './session-end-boundary'

const { path } = vi.hoisted(() => ({ path: { current: '/en/words/der-mann' } }))
vi.mock('next/navigation', async (actual) => ({ ...(await actual<typeof import('next/navigation')>()), usePathname: () => path.current }))

function Page({ fail }: { fail: () => Promise<null> }) {
  const [, action] = useActionState(fail, null)
  return (
    <form action={action}>
      <button type="submit">Send</button>
    </form>
  )
}

function show(error: Error, Around: React.ComponentType<{ children: React.ReactNode }> | typeof Fragment = Fragment) {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState({}, '', '/en/words/der-mann?tab=forms')
  path.current = '/en/words/der-mann'
  const page = () => (
    <NextIntlClientProvider locale="en" messages={en}>
      <Around>
        <SessionEndBoundary>
          <Page fail={() => Promise.reject(error)} />
        </SessionEndBoundary>
      </Around>
    </NextIntlClientProvider>
  )
  const view = render(page())
  fireEvent.click(screen.getByRole('button'))
  return { rerender: () => view.rerender(page()) }
}

describe('an action that is refused because the session has ended', () => {
  test('leads to signing in and back to the page', async () => {
    show(new Error('session-ended'))

    expect(await screen.findByRole('heading', { name: 'Your session has ended' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/login?next=%2Fen%2Fwords%2Fder-mann%3Ftab%3Dforms')
  })

  test('makes way for the page the learner goes to, also with Back', async () => {
    const { rerender } = show(new Error('session-ended'))
    await screen.findByRole('heading', { name: 'Your session has ended' })

    path.current = '/en/words'
    rerender()

    expect(screen.queryByRole('heading', { name: 'Your session has ended' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  test('that failed for another reason is left to the next boundary', async () => {
    let caught: unknown
    class Outer extends Component<{ children: React.ReactNode }> {
      state = { failed: false }
      static getDerivedStateFromError(error: unknown) {
        caught = error
        return { failed: true }
      }
      render() {
        return this.state.failed ? <p>Something went wrong</p> : this.props.children
      }
    }
    const error = new Error('offline')
    show(error, Outer)

    expect(await screen.findByText('Something went wrong')).toBeInTheDocument()
    expect(caught).toBe(error)
  })
})
