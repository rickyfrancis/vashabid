import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import { memoryStore, Outbox } from '@/features/installable-app/outbox/outbox'
import { OutboxContext } from '@/features/installable-app/outbox-context'
import { act, fireEvent, render, screen } from '@/test/render'
import en from '../../../messages/en.json'
import { SignOutButton } from './sign-out-button'

async function show(recordings: number) {
  const outbox = new Outbox(memoryStore(), {})
  for (let i = 0; i < recordings; i++) await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: `t${i}` })
  await outbox.add({ account: 'b2', kind: 'recording', payload: 'x', task: 'other' })
  const signedOut = vi.fn((event: React.FormEvent) => event.preventDefault())
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <OutboxContext.Provider value={{ account: 'a1', outbox }}>
        <form onSubmit={signedOut}>
          <SignOutButton>Sign out</SignOutButton>
        </form>
      </OutboxContext.Provider>
    </NextIntlClientProvider>,
  )
  const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
  return { outbox, press, signedOut }
}

describe('signing out with recordings that wait on the device (#169)', () => {
  it('warns first, and Cancel keeps them and the session', async () => {
    const { outbox, press, signedOut } = await show(2)
    await press('Sign out')
    expect(screen.getByRole('alert')).toHaveTextContent('2 recordings have not been sent yet and will be deleted.')

    await press('Cancel')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(signedOut).not.toHaveBeenCalled()
    expect((await outbox.state('a1')).waiting).toBe(2)
  })

  it('deletes what waits for this account only when the learner signs out anyway', async () => {
    const { outbox, press, signedOut } = await show(1)
    await press('Sign out')
    expect(screen.getByRole('alert')).toHaveTextContent('1 recording has not been sent yet and will be deleted.')
    await press('Sign out anyway')

    expect(signedOut).toHaveBeenCalledTimes(1)
    expect((await outbox.state('a1')).waiting).toBe(0)
    expect((await outbox.state('b2')).waiting).toBe(1)
  })

  it('signs out at once when nothing waits', async () => {
    const { press, signedOut } = await show(0)
    await press('Sign out')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(signedOut).toHaveBeenCalledTimes(1)
  })
})
