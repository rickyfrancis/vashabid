import 'server-only'

import type { ReactNode } from 'react'

import { newDesign } from '@/features/design/rollout.server'

/**
 * The layout of a page with a player. Where the new design shows, the app's header and footer are out of the way from
 * the loading state on, so that nothing moves when the player arrives. `gate` still answers first (#166).
 */
export function playerRoute<Props extends { children: ReactNode }>(gate: (props: Props) => Promise<ReactNode>) {
  return async function PlayerRouteLayout(props: Props) {
    const gated = await gate(props)
    if (!(await newDesign('players'))) return gated
    return (
      <div className="flex flex-1 flex-col" data-player-route="">
        {gated}
      </div>
    )
  }
}
