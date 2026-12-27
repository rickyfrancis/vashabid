import { afterEach, describe, expect, test, vi } from 'vitest'

import { act, render, screen } from '@/test/render'
import { ScrollRegion } from '.'

/** jsdom lays nothing out: this stands for the browser's observer, which reports an element only to those watching it. */
const watchers: { elements: Set<Element>; report: () => void }[] = []
class FakeResizeObserver {
  elements = new Set<Element>()
  constructor(report: () => void) {
    watchers.push({ elements: this.elements, report })
  }
  observe(element: Element) {
    this.elements.add(element)
  }
  disconnect() {
    this.elements.clear()
  }
}
const resized = (element: Element) =>
  act(() => {
    for (const { elements, report } of watchers) if (elements.has(element)) report()
  })

const widths = (element: Element, content: number, box: number) => {
  Object.defineProperty(element, 'scrollWidth', { configurable: true, value: content })
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: box })
}

afterEach(() => {
  watchers.length = 0
  vi.unstubAllGlobals()
})

describe('ScrollRegion (#242)', () => {
  test('notices a table deeper inside it that grows wider later', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    render(
      <>
        <h2 id="name">Endings</h2>
        <ScrollRegion labelledBy="name">
          <div>
            <div>
              <table />
            </div>
          </div>
        </ScrollRegion>
      </>,
    )
    const table = screen.getByRole('table')
    const box = table.parentElement!.parentElement!.parentElement!
    widths(box, 300, 300)
    resized(box)
    expect(screen.queryByRole('region')).toBeNull()

    // A web font arrives: the table outgrows the box while the box and the wrappers keep their size.
    widths(box, 500, 300)
    resized(table)
    expect(screen.getByRole('region', { name: 'Endings' })).toHaveAttribute('tabindex', '0')
  })
})
