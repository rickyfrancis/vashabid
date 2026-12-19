import 'server-only'

import { cookies } from 'next/headers'
import { unstable_cache } from 'next/cache'
import type { Payload } from 'payload'
import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { getPayloadClient } from '@/lib/payload'
import { viewOldCookie } from './view-old'
import { isNewDesign, noDesignSwitches, type DesignArea, type DesignSwitches } from './rollout'


/** The switches as stored. A database error escapes, so the cache never keeps a failure. */
export async function readDesignSwitches(payload: Payload): Promise<DesignSwitches> {
  const stored = await payload.findGlobal({ depth: 0, overrideAccess: true, slug: 'design-preview' })
  return { frame: stored.frame === true, exam: stored.exam === true, players: stored.players === true }
}

/** Every request asks, so the answer is kept for a short while and forgotten at once when an admin saves the global. */
const cachedSwitches = unstable_cache(async () => readDesignSwitches(await getPayloadClient()), ['design-preview'], {
  revalidate: 60,
  tags: ['design-preview'],
})
const readSwitches = cache(async (): Promise<DesignSwitches> => {
  try {
    return await cachedSwitches()
  } catch {
    // A database that is not there yet (the build, a first start): nothing is switched on, for this request only.
    return noDesignSwitches
  }
})

/** Whether the person asking sees the new design in `area`: admins always, everyone else once the area is on. */
export async function newDesign(area: DesignArea, user?: { role: string } | null): Promise<boolean> {
  const who = user === undefined ? ((await getSession())?.user ?? null) : user
  const adminViewsOld = who?.role === 'admin' && (await cookies()).get(viewOldCookie)?.value === 'old'
  return isNewDesign(area, who, await readSwitches(), { adminViewsOld })
}

/** Whether any area shows the new design to this person: decides whether its fonts are worth preloading. */
export async function anyNewDesign(): Promise<boolean> {
  const session = await getSession()
  const results = await Promise.all((['frame', 'exam', 'players'] as const).map((a) => newDesign(a, session?.user ?? null)))
  return results.some(Boolean)
}
