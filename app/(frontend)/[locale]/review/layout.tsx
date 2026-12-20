import type { ReactNode } from 'react'

import { getSession } from '@/features/auth/session.server'
import { playerRoute } from '@/features/exam-area/player/route-layout'

const Player = playerRoute(async ({ children }: { children: ReactNode }) => children)

/** A learner's review is a player where the new design shows (#178); a visitor keeps the page with its header. */
export default async function ReviewLayout({ children }: { children: ReactNode }) {
  return (await getSession())?.user ? <Player>{children}</Player> : children
}
