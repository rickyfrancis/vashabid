'use server'

import { cookies, headers } from 'next/headers'

import { getSession } from '@/features/auth/session.server'
import { designChange } from './choice'
import { modeCookie, textSizeCookie, themeCookie, type DesignPreferences } from './preferences'
import { getDesignPreferences } from './preferences.server'
import { viewOldCookie } from './view-old'

const oneYear = 31_536_000

/**
 * Stores a change of theme, mode or text size: in the cookies, so the next page paints right away, and on the account,
 * so the choice follows the learner to another browser. Returns what now holds.
 */
export async function saveDesignChoice(change: Partial<Record<keyof DesignPreferences, unknown>>): Promise<DesignPreferences> {
  // A server action is a public address: what arrives need not be what the type says.
  if (typeof change !== 'object' || change === null) throw new Error('Not a choice of the look')
  const { changed, next } = designChange(await getDesignPreferences(), change)
  const jar = await cookies()
  const attributes = { httpOnly: false, maxAge: oneYear, path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production' } as const
  if (changed.theme) jar.set(themeCookie, changed.theme, attributes)
  if (changed.mode) jar.set(modeCookie, changed.mode, attributes)
  if (changed.textSize) jar.set(textSizeCookie, changed.textSize, attributes)

  const session = await getSession()
  if (session && Object.keys(changed).length > 0) {
    const { UserRepository } = await import('@/features/auth/repository')
    await new UserRepository().updatePreferences(
      session.user.id,
      {
        ...(changed.mode && { colorMode: changed.mode }),
        ...(changed.textSize && { textSize: changed.textSize }),
        ...(changed.theme && { theme: changed.theme }),
      },
      { headers: await headers(), user: { ...session.user, collection: 'users' } },
    )
  }
  return next
}

/** An admin looks at the old interface (`old`) or the new one again (`new`). Nobody else can. */
export async function setDesignView(view: 'new' | 'old'): Promise<void> {
  const session = await getSession()
  if (session?.user.role !== 'admin') return
  const jar = await cookies()
  if (view === 'old') {
    jar.set(viewOldCookie, 'old', { httpOnly: true, maxAge: oneYear, path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
  } else {
    jar.delete(viewOldCookie)
  }
}
