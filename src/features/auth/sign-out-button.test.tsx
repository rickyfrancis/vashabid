import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { emptyPlan } from '@/features/exam-area/writing/letter'
import { letterBackup } from '@/features/exam-area/writing/letter-backup'
import { memoryStore, Outbox } from '@/features/installable-app/outbox/outbox'
import { OutboxContext } from '@/features/installable-app/outbox-context'
import { act, fireEvent, render, screen } from '@/test/render'
import en from '../../../messages/en.json'

const { endSession } = vi.hoisted(() => ({ endSession: vi.fn() }))
vi.mock('./actions', () => ({ endSession }))

const { SignOutButton } = await import('./sign-out-button')

const keptLetter = (account: number, id: number) =>
  letterBackup.keep({ account, id, window: 'aaaaaaaaaaaaaaaa' }, { base: 'r0', builtOn: {}, letter: { plan: emptyPlan(), text: 'Hallo' }, revision: 'aaaaaaaaaaaaaaaa-1', task: 9 })

async function show({ letters = 0, recordings = 0 } = {}) {
  const outbox = new Outbox(memoryStore(), {})
  for (let i = 0; i < recordings; i++) await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: `t${i}` })
  await outbox.add({ account: 'b2', kind: 'recording', payload: 'x', task: 'other' })
  for (let i = 0; i < letters; i++) keptLetter(5, 10 + i)
  keptLetter(6, 1)
  const submitted = vi.fn((event: React.FormEvent) => event.preventDefault())
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <OutboxContext.Provider value={{ account: 'a1', outbox }}>
        <form onSubmit={submitted}>
          <input name="locale" type="hidden" value="en" />
          <SignOutButton account={5}>Sign out</SignOutButton>
        </form>
      </OutboxContext.Provider>
    </NextIntlClientProvider>,
  )
  const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
  const waiting = async () => ({ letters: letterBackup.find(5, {}).length, recordings: (await outbox.state('a1')).waiting })
  return { outbox, press, submitted, waiting }
}

const assign = vi.fn()
beforeEach(() => {
  localStorage.clear()
  endSession.mockReset()
  endSession.mockResolvedValue('/en/login')
  assign.mockReset()
  vi.stubGlobal('location', { ...window.location, assign })
})
afterEach(() => void vi.unstubAllGlobals())

describe('signing out with things that wait on the device (#169)', () => {
  it.each([
    [{ recordings: 2 }, '2 recordings have not been sent yet and will be deleted.'],
    [{ letters: 1 }, '1 letter has not been sent yet and will be deleted.'],
    [{ letters: 2, recordings: 1 }, '1 recording and 2 letters have not been sent yet and will be deleted.'],
  ])('warns first (%o), and Cancel keeps it all and the session', async (has, warning) => {
    const { press, submitted, waiting } = await show(has)
    await press('Sign out')
    expect(screen.getByRole('alert')).toHaveTextContent(warning)

    await press('Cancel')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(submitted).not.toHaveBeenCalled()
    expect(endSession).not.toHaveBeenCalled()
    expect(await waiting()).toEqual({ letters: 0, recordings: 0, ...has })
  })

  it('deletes what waits for this account only, once the sign-out has succeeded', async () => {
    const { outbox, press, waiting } = await show({ letters: 1, recordings: 1 })
    await press('Sign out')
    await press('Sign out anyway')

    expect(endSession).toHaveBeenCalledTimes(1)
    expect((endSession.mock.calls[0][0] as FormData).get('locale')).toBe('en')
    expect(await waiting()).toEqual({ letters: 0, recordings: 0 })
    expect((await outbox.state('b2')).waiting).toBe(1)
    expect(letterBackup.find(6, {})).toHaveLength(1)
    expect(assign).toHaveBeenCalledWith('/en/login')
  })

  it('keeps everything when the sign-out fails, says why, and warns again on the next try', async () => {
    endSession.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const { press, waiting } = await show({ recordings: 1 })
    await press('Sign out')
    await press('Sign out anyway')

    expect(await waiting()).toEqual({ letters: 0, recordings: 1 })
    expect(screen.getByText('This needs an internet connection.')).toBeInTheDocument()
    expect(assign).not.toHaveBeenCalled()

    await press('Cancel')
    await press('Sign out')
    expect(screen.getByRole('alert')).toHaveTextContent('1 recording has not been sent yet')
  })

  it('leads to the sign-in page, keeping everything, when the session had already ended', async () => {
    endSession.mockRejectedValueOnce(new Error('session-ended'))
    const { press, waiting } = await show({ letters: 1, recordings: 1 })
    await press('Sign out')
    await press('Sign out anyway')

    expect(assign).toHaveBeenCalledWith('/en/login')
    expect(screen.queryByText('This needs an internet connection.')).not.toBeInTheDocument()
    expect(await waiting()).toEqual({ letters: 1, recordings: 1 })
  })

  it('signs out at once when nothing waits, and checks anew the next time', async () => {
    const { outbox, press, submitted } = await show()
    await press('Sign out')
    expect(submitted).toHaveBeenCalledTimes(1)

    // That request failed (offline), and something has been recorded since.
    await outbox.add({ account: 'a1', kind: 'recording', payload: 'x', task: 'later' })
    await press('Sign out')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(submitted).toHaveBeenCalledTimes(1)
  })
})
