import type { ReactNode } from 'react'
import { afterAll, beforeEach, describe } from 'vitest'

import { TaskPlayer } from '@/components/player/task-player'
import { act } from '@/test/render'
import { examPath } from '@/features/exams/paths'

let current: 'player' | 'today' = 'today'

// jsdom draws no dialogs: open and closed is all a test needs of them.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}

/** Whether the running test is the one in the player. */
export const isPlayer = (): boolean => current === 'player'

/** How many dialogs stand open. */
export const openDialogs = (): number => document.querySelectorAll('dialog[open]').length

/** Whether a link off the page is answered by a question; the question is closed again. */
export function asksBeforeLeaving(): boolean {
  const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '/elsewhere' }))
  link.addEventListener('click', (event) => event.preventDefault())
  act(() => link.click())
  const asked = openDialogs() > 0
  act(() => document.querySelector<HTMLDialogElement>('dialog[open]')?.close())
  link.remove()
  return asked
}

/** A screen's tests, over today's page and in the player (#178): only the look may differ. */
export function describeBothDesigns(name: string, tests: () => void) {
  describe.each(['today', 'player'] as const)(`${name} (%s)`, (design) => {
    beforeEach(() => {
      current = design
    })
    afterAll(() => {
      current = 'today'
    })
    tests()
  })
}

export const inDesign = (screen: ReactNode): ReactNode =>
  current === 'player' ? (
    <TaskPlayer area="neutral" onLeave={examPath('dtz-b1', 'practise')} title="Player">
      {screen}
    </TaskPlayer>
  ) : (
    screen
  )
