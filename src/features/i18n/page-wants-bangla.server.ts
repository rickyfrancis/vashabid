import 'server-only'

import { getLocale } from 'next-intl/server'
import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'

import { getInitialSupportMode } from './support-mode.server'

/** Whether the request's reader wants Bangla: any support mode but English (#43). */
export const pageWantsBangla = cache(async (): Promise<boolean> => {
  const [locale, session] = await Promise.all([getLocale(), getSession()])

  return (await getInitialSupportMode(locale === 'bn' ? 'bn' : 'en', session?.user.supportMode)) !== 'en'
})
