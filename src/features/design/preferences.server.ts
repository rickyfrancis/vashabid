import 'server-only'

import { cookies } from 'next/headers'
import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { cookiesDiffer, parseDesignPreferences, resolveDesignPreferences, type DesignPreferences } from './preferences'

/** The look for this request, and whether the browser's cookies have to be rewritten to it. */
export const getDesignState = cache(async (): Promise<{ preferences: DesignPreferences; syncCookies: boolean }> => {
  const jar = await cookies()
  const fromCookie = parseDesignPreferences((name) => jar.get(name)?.value)
  const session = await getSession()
  const preferences = resolveDesignPreferences(fromCookie, session?.user.design ?? null)
  return { preferences, syncCookies: cookiesDiffer(fromCookie, preferences, Boolean(session)) }
})

/** Theme, mode and text size for this request: a visitor's cookie, or the signed-in account's choice. */
export const getDesignPreferences = async (): Promise<DesignPreferences> => (await getDesignState()).preferences
