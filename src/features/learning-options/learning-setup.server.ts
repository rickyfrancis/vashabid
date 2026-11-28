import 'server-only'

import { cookies, headers } from 'next/headers'
import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { BatchRepository } from '@/features/batches/repository'
import {
  LEARNING_OPTIONS_COOKIE,
  LEARNING_OPTIONS_COOKIE_MAX_AGE,
  learningSetupCookieValue,
  parseLearningSetupCookie,
  resolveLearningSetup,
  type LearningSetup,
} from './options'

/** The visitor cookie's learning options, or nothing when it is missing or invalid. */
export async function getVisitorLearningSetup(): Promise<LearningSetup | undefined> {
  const store = await cookies()
  return parseLearningSetupCookie(store.get(LEARNING_OPTIONS_COOKIE)?.value)
}

/**
 * The learning options this request renders with: the signed-in learner's
 * profile, then the visitor cookie, then the plain view.
 */
export const getLearningSetup = cache(async (): Promise<LearningSetup> => {
  const [session, store] = await Promise.all([getSession(), cookies()])
  return resolveLearningSetup(
    store.get(LEARNING_OPTIONS_COOKIE)?.value,
    session?.profile?.learning ?? null,
  )
})

/**
 * Writes the visitor cookie: one year, the same attributes as the support mode
 * cookie (which the browser writes, Secure on https; here the proxy says so).
 */
export async function writeLearningSetupCookie(setup: LearningSetup): Promise<void> {
  const [store, requestHeaders] = await Promise.all([cookies(), headers()])
  store.set(LEARNING_OPTIONS_COOKIE, learningSetupCookieValue(setup), {
    httpOnly: false,
    maxAge: LEARNING_OPTIONS_COOKIE_MAX_AGE,
    path: '/',
    sameSite: 'lax',
    secure: requestHeaders.get('x-forwarded-proto') === 'https',
  })
}

/** The batches a learner can choose from: the listed ones, or batch 1 before any import. */
export async function getBatchNumbers(): Promise<number[]> {
  const batches = await new BatchRepository().findAll()
  return batches.length > 0 ? batches.map((entry) => entry.batch) : [1]
}
