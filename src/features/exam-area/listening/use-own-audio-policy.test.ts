import { afterEach, expect, test, vi } from 'vitest'

import { renderHook } from '@testing-library/react'
import { useOwnAudioPolicy } from './use-own-audio-policy'

const reload = vi.fn()
const loadedAt = (url: string) => {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: url } as PerformanceEntry])
  vi.stubGlobal('location', { reload })
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  reload.mockReset()
})

/** A page that came by `Link` has the policy of the page that was loaded, which may not let it play the site's audio (#146). */
test('a listening page loads itself again when it came from a page that may not play its audio', () => {
  loadedAt('http://localhost/en/exams/dtz-b1/practise')
  renderHook(() => useOwnAudioPolicy())
  expect(reload).toHaveBeenCalledTimes(1)
})

test.each(['http://localhost/en/exams/dtz-b1/practise/listening/4', 'http://localhost/bn/exams/dtz-b1/practise/listening/attempt/12', 'http://localhost/en/exams/dtz-b1/practise/dictation'])(
  'and not when it was loaded as one: %s',
  (url) => {
    loadedAt(url)
    renderHook(() => useOwnAudioPolicy())
    expect(reload).not.toHaveBeenCalled()
  },
)
