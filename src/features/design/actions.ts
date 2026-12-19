'use server'

import { cookies, headers } from 'next/headers'

import { getSession } from '@/features/auth/session.server'
import { applyDesignChoice } from './choice'
import { modeCookie, textSizeCookie, themeCookie, type DesignPreferences } from './preferences'
import { getDesignPreferences } from './preferences.server'
import { viewOldCookie } from './view-old'

const oneYear = 31_536_000

/**
 * Stores a change of theme, mode or text size: in the cookies, so the next page paints right away, and on the account,
 * so the choice follows the learner to another browser. Returns what now holds.
 */
export async function saveDesignChoice(change: Partial<Record<keyof DesignPreferences, unknown>>): Promise<DesignPreferences> {
  const next = applyDesignChoice(await getDesignPreferences(), change)
  const jar = await cookies()
  const attributes = { httpOnly: false, maxAge: oneYear, path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production' } as const
  jar.set(themeCookie, next.theme, attributes)
  jar.set(modeCookie, next.mode, attributes)
  jar.set(textSizeCookie, next.textSize, attributes)

  const session = await getSession()
  if (session) {
    const { UserRepository } = await import('@/features/auth/repository')
    await new UserRepository().updatePreferences(
      session.user.id,
      { colorMode: next.mode, textSize: next.textSize, theme: next.theme },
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
