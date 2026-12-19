'use server'

import { cookies, headers } from 'next/headers'

import { getSession } from '@/features/auth/session.server'
import { applyDesignChoice } from './choice'
import { designCookies, type DesignPreferences } from './preferences'
import { getDesignPreferences } from './preferences.server'
import { viewOldCookie } from './rollout.server'

/**
 * Stores a change of theme, mode or text size: in the cookies, so the next page paints right away, and on the account,
 * so the choice follows the learner to another browser. Returns what now holds.
 */
export async function saveDesignChoice(change: Partial<Record<keyof DesignPreferences, unknown>>): Promise<DesignPreferences> {
  const next = applyDesignChoice(await getDesignPreferences(), change)
  const jar = await cookies()
  for (const cookie of designCookies(next)) {
    jar.set(cookie.name, cookie.value, {
      httpOnly: false,
      maxAge: cookie.maxAge,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    })
  }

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
    jar.set(viewOldCookie, 'old', { httpOnly: true, path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
  } else {
    jar.delete(viewOldCookie)
  }
}
