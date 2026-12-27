import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { OnScreen } from './on-screen'

vi.mock('next/navigation', () => ({ useParams: () => ({ locale: 'bn' }) }))

let visibility: DocumentVisibilityState = 'visible'
const sent = vi.fn<(address: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 204 }))
const bodies = () => sent.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as unknown)
const settle = () => act(() => vi.advanceTimersByTimeAsync(10))
const turn = async (state: DocumentVisibilityState) => {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  vi.stubGlobal('fetch', sent)
})
afterEach(async () => {
  cleanup()
  await vi.runAllTimersAsync()
  sent.mockClear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a page that is on screen asks to have what it showed stored (#221)', () => {
  test('one request, for everything on the screen together', async () => {
    render(
      <>
        <OnScreen />
        <OnScreen plan="seal" snapshot />
      </>,
    )
    await settle()
    expect(sent).toHaveBeenCalledTimes(1)
    const [address, init] = sent.mock.calls[0]!
    expect(address).toBe('/bn/on-screen')
    expect(init).toMatchObject({ headers: { 'Content-Type': 'application/json' }, keepalive: true, method: 'POST', redirect: 'manual' })
    expect(bodies()).toEqual([{ plan: 'seal', snapshot: true }])
  })

  test('the snapshot is asked for once while the page stands, and again on a new day', async () => {
    vi.setSystemTime(new Date('2026-06-01T10:00:00Z'))
    const page = render(<OnScreen plan="monday" snapshot />)
    await settle()
    await turn('hidden')
    await turn('visible')
    page.rerender(<OnScreen plan="later" snapshot />)
    await settle()
    vi.setSystemTime(new Date('2026-06-02T10:00:00Z'))
    await turn('hidden')
    await turn('visible')
    expect(bodies()).toEqual([{ plan: 'monday', snapshot: true }, { plan: 'monday' }, { plan: 'later' }, { plan: 'later', snapshot: true }])
  })

  // Snapshots are kept by the UTC day: just after midnight in Berlin is still the day before.
  test('the snapshot goes by the day it is kept by: seen just after midnight and again in the morning', async () => {
    vi.setSystemTime(new Date('2026-05-31T22:10:00Z'))
    render(<OnScreen snapshot />)
    await settle()
    vi.setSystemTime(new Date('2026-06-01T06:00:00Z'))
    await turn('hidden')
    await turn('visible')
    expect(bodies()).toEqual([{ snapshot: true }, { snapshot: true }])
  })

  test('a page whose plan is not the stored one asks once to be rendered anew, never one time after another', async () => {
    const anew = vi.fn()
    window.addEventListener('next:shown-from-cache', anew)
    const differs = async () => Response.json({ planDiffers: true })
    sent.mockImplementationOnce(differs).mockImplementationOnce(differs)
    const page = render(<OnScreen plan="mine" />)
    await settle()
    expect(anew).toHaveBeenCalledTimes(1)
    page.rerender(<OnScreen plan="still-not" />)
    await settle()
    expect(anew).toHaveBeenCalledTimes(1)
    // Once a plan is stored as shown, a later one that is not asks again.
    page.rerender(<OnScreen plan="stored" />)
    await settle()
    expect(anew).toHaveBeenCalledTimes(1)
    sent.mockImplementationOnce(differs)
    page.rerender(<OnScreen plan="another" />)
    await settle()
    expect(anew).toHaveBeenCalledTimes(2)
    window.removeEventListener('next:shown-from-cache', anew)
  })

  test('a snapshot that could not be asked for is asked for at the next opening', async () => {
    sent.mockRejectedValueOnce(new TypeError('offline'))
    render(<OnScreen snapshot />)
    await settle()
    await turn('hidden')
    await turn('visible')
    expect(bodies()).toEqual([{ snapshot: true }, { snapshot: true }])
  })

  test('not before the page is visible, and again when the app comes to the front', async () => {
    visibility = 'hidden'
    render(<OnScreen snapshot />)
    await settle()
    expect(sent).not.toHaveBeenCalled()
    await turn('visible')
    expect(sent).toHaveBeenCalledTimes(1)
    await turn('hidden')
    await turn('visible')
    expect(sent).toHaveBeenCalledTimes(2)
  })

  test('again for a page restored by the back button, and for a page that shows something new', async () => {
    const page = render(<OnScreen plan="monday" />)
    await settle()
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await settle()
    page.rerender(<OnScreen plan="tuesday" />)
    await settle()
    expect(bodies()).toEqual([{ plan: 'monday' }, { plan: 'monday' }, { plan: 'tuesday' }])
  })

  test('a request that fails breaks nothing, and a page that is gone asks no more', async () => {
    sent.mockRejectedValueOnce(new TypeError('offline'))
    const page = render(<OnScreen />)
    await settle()
    page.unmount()
    await turn('visible')
    expect(sent).toHaveBeenCalledTimes(1)
  })
})
