import type { ReactNode } from 'react'
import { afterAll, beforeEach, describe } from 'vitest'

import { TaskPlayer } from '@/components/player/task-player'

let current: 'player' | 'today' = 'today'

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
    <TaskPlayer area="neutral" onLeave="/exam/practise" title="Player">
      {screen}
    </TaskPlayer>
  ) : (
    screen
  )
