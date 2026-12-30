import { afterEach, expect, test, vi } from 'vitest'

import { renderHook } from '@testing-library/react'
import { asksLocationOn, showsVideoOn } from '@/lib/security-headers'
import { useOwnPolicy } from './use-own-policy'

const reload = vi.fn()
/** The page was loaded at `url`, and the address is `now`: another where a link led on without a load. */
const loadedAt = (url: string, now = 'http://localhost/en/somewhere-else') => {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: url } as PerformanceEntry])
  vi.stubGlobal('location', { pathname: new URL(now).pathname, reload })
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  reload.mockReset()
})

/** A page reached by `Link` or a redirect keeps the policy of the page that was loaded (#257). */
test.each([
  [showsVideoOn, 'http://localhost/en/exams/dtz-b1/practise/sheets'],
  [showsVideoOn, 'http://localhost/en/exams/dtz-b1/practise'],
  [asksLocationOn, 'http://localhost/en/exams/dtz-b1/practise/sheets/4?again=1'],
  [asksLocationOn, 'http://localhost/en/exams/dtz-b1/practise'],
])('loads the page again when it came from a page without its leave: %o %s', (allows, url) => {
  loadedAt(url)
  renderHook(() => useOwnPolicy(allows))
  expect(reload).toHaveBeenCalledTimes(1)
})

test.each([
  [showsVideoOn, 'http://localhost/bn/exams/dtz-b1/practise/sheets/4'],
  [asksLocationOn, 'http://localhost/en/exams/dtz-b1/practise/sheets?again=4'],
])('and not when it was loaded with it: %o %s', (allows, url) => {
  loadedAt(url)
  renderHook(() => useOwnPolicy(allows))
  expect(reload).not.toHaveBeenCalled()
})

/** An encoded address is served as the page it spells, with the ordinary policy: loading it again changes nothing. */
test.each([
  [showsVideoOn, 'http://localhost/en/exams/dtz-b1/practise/sheets/%31%32'],
  [asksLocationOn, 'http://localhost/en/exams/dtz-b1/practise/%73heets'],
])('and not where the page was loaded at the very address it is on: %o %s', (allows, url) => {
  loadedAt(url, url)
  renderHook(() => useOwnPolicy(allows))
  expect(reload).not.toHaveBeenCalled()
})

test('and not where the page needs no leave', () => {
  loadedAt('http://localhost/en/exams/dtz-b1/practise')
  renderHook(() => useOwnPolicy(null))
  expect(reload).not.toHaveBeenCalled()
})
