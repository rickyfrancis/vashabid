import { renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { useOwnPolicy } from './use-own-policy'

const reload = vi.fn()
const loadedAt = (url: string, now: string) => {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: url } as PerformanceEntry])
  vi.stubGlobal('location', { pathname: new URL(now).pathname, reload })
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  reload.mockReset()
})

test('loads a recording page again that was reached from a page without the leave to record', () => {
  loadedAt('http://localhost/en/login', 'http://localhost/en/shadowing')
  renderHook(() => useOwnPolicy())
  expect(reload).toHaveBeenCalledTimes(1)
})

/** An encoded address is served as the page it spells, with the ordinary policy: loading it again changes nothing. */
test('does not load a page again and again at the address it was loaded at', () => {
  loadedAt('http://localhost/en/%73hadowing', 'http://localhost/en/%73hadowing')
  renderHook(() => useOwnPolicy())
  expect(reload).not.toHaveBeenCalled()
})

test('leaves a page alone that was loaded with the leave', () => {
  loadedAt('http://localhost/en/shadowing', 'http://localhost/en/shadowing')
  renderHook(() => useOwnPolicy())
  expect(reload).not.toHaveBeenCalled()
})
