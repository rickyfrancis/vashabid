import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { fireEvent, render, screen } from '@/test/render'
import enMessages from '../../../messages/en.json'
import { PlayerFrame } from './player-frame'

/**
 * jsdom has no layout: every element is given its place. The window is 768 px high, the bar ends at 56 px, the answer
 * bar begins at 500 px.
 */
let scrollBy: ReturnType<typeof vi.fn>
beforeEach(() => {
  scrollBy = vi.fn()
  vi.stubGlobal('scrollBy', scrollBy)
})
afterEach(() => vi.unstubAllGlobals())

function place(element: Element, top: number, bottom: number) {
  const rect = { bottom, height: bottom - top, left: 0, right: 360, top, width: 360, x: 0, y: top } as DOMRect
  element.getBoundingClientRect = () => rect
  element.getClientRects = () => [rect] as unknown as DOMRectList
}

/** Focuses the field as the keyboard does, at its place, and says how it was scrolled to. */
function focused(top: number, bottom: number, above?: { bottom: number; top: number }) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <PlayerFrame answerBar={<button type="button">Hand in</button>} area="hoeren" title="Hören">
        {above ? <div className="ds-pl-rec" style={{ position: 'sticky' }} /> : null}
        <textarea aria-label="field" />
      </PlayerFrame>
    </NextIntlClientProvider>,
  )
  const field = screen.getByRole('textbox')
  place(document.querySelector('.ds-pl-bar')!, 0, 56)
  place(document.querySelector('.ds-pl-answerbar')!, 500, 560)
  if (above) place(document.querySelector('.ds-pl-rec')!, above.top, above.bottom)
  place(field, top, bottom)
  const matches = field.matches.bind(field)
  field.matches = (selector: string) => selector === ':focus-visible' || matches(selector)
  const scrollIntoView = vi.fn()
  field.scrollIntoView = scrollIntoView
  fireEvent.focus(field)
  return scrollIntoView
}

test('a field under the answer bar is brought to the middle', () => {
  expect(focused(510, 550)).toHaveBeenCalledWith({ behavior: 'instant', block: 'center' })
})

test('a field taller than the room between the bars, part of it in sight, is left where it is', () => {
  const scrollIntoView = focused(200, 900)
  expect(scrollIntoView).not.toHaveBeenCalled()
  expect(scrollBy).not.toHaveBeenCalled()
})

test('a field taller than the room between the bars, none of it in sight, is scrolled only until its start shows', () => {
  const scrollIntoView = focused(520, 1100)
  expect(scrollIntoView).not.toHaveBeenCalled()
  expect(scrollBy).toHaveBeenCalledWith({ behavior: 'instant', top: 520 - 56 - 8 })
})

test('a field partly under the recording that stays under the bar is scrolled clear', () => {
  expect(focused(280, 340, { bottom: 300, top: 56 })).toHaveBeenCalledWith({ behavior: 'instant', block: 'center' })
})

test('a field below the recording, clear of it, is left where it is', () => {
  expect(focused(400, 440, { bottom: 340, top: 80 })).not.toHaveBeenCalled()
})

test('a field below what the on-screen keyboard leaves of the window is scrolled into it', () => {
  vi.stubGlobal('visualViewport', { height: 300, offsetTop: 0 })
  expect(focused(320, 360)).toHaveBeenCalled()
})
