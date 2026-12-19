import 'server-only'

import { cookies } from 'next/headers'
import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { parseDesignPreferences, resolveDesignPreferences, type DesignPreferences } from './preferences'

/** Theme, mode and text size for this request: the account's choice wins over the cookie. */
export const getDesignPreferences = cache(async (): Promise<DesignPreferences> => {
  const jar = await cookies()
  const fromCookie = parseDesignPreferences((name) => jar.get(name)?.value)
  const session = await getSession()
  return resolveDesignPreferences(fromCookie, session?.user.design ?? null)
})
