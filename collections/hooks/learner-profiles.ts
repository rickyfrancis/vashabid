import type {
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
} from 'payload'
import { APIError } from 'payload'
import { parseCookies } from 'payload/shared'

import {
  LEARNING_OPTIONS_COOKIE,
  parseLearningSetupCookie,
} from '../../src/features/learning-options/options'
import { getActivePayloadUser } from '../../src/lib/payload/access/values'

/**
 * Carries a visitor's learning options and current batch over to the learner
 * profile they create once they have signed up.
 *
 * The cookie is the learner's own browser state, read from the request (it is
 * parsed by the shared schema, so an invalid one carries nothing). Whatever
 * the new profile states itself wins, field by field. It runs in
 * `beforeOperation`, before the field pass fills in the defaults, so an unset
 * option can still be told from one chosen off. An admin creating someone
 * else's profile does not hand over their own browser's options.
 */
export const carryOverVisitorLearningOptions: CollectionBeforeOperationHook = ({
  args,
  operation,
  req,
}) => {
  if (operation !== 'create') return args

  const user = getActivePayloadUser(req.user)
  const data = (args.data ?? {}) as Record<string, unknown>

  if (!user) return args
  if (data.user !== undefined && data.user !== null && data.user !== user.id) return args

  const setup = parseLearningSetupCookie(
    req.headers ? parseCookies(req.headers).get(LEARNING_OPTIONS_COOKIE) : undefined,
  )

  if (!setup) return args

  return {
    ...args,
    data: {
      ...data,
      learningOptions: data.learningOptions ?? setup.options,
      startingBatch: data.startingBatch ?? setup.batch,
    },
  }
}

/**
 * Forces a new profile to belong to whoever is making the request.
 *
 * `user` is the ownership key every access policy on this collection reads, so
 * letting a caller choose it would let one learner file a profile against
 * another account. Admins are exempt because they legitimately create profiles
 * on someone else's behalf from the admin panel.
 *
 * This is the `forceNewFeedbackStatus` pattern: field access has already run by
 * the time a collection `beforeValidate` fires, so the hook sets the trusted
 * value rather than racing an injected one.
 */
export const forceProfileOwner: CollectionBeforeValidateHook = ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data

  const user = getActivePayloadUser(req.user)

  if (!user) return data
  if (user.role === 'admin' && (data ?? {}).user) return data

  return {
    ...(data ?? {}),
    user: user.id,
  }
}

/**
 * Refuses a second profile for the same user.
 *
 * The `user` field is also `unique`, which is the real guarantee; this hook
 * exists so the failure arrives as a clear API error instead of a database
 * constraint violation, and so the rule is visible where the other create rules
 * live.
 */
export const preventDuplicateProfile: CollectionBeforeValidateHook = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data

  const owner = (data ?? {}).user

  if (owner === undefined || owner === null) return data

  const { totalDocs } = await req.payload.count({
    collection: 'learner-profiles',
    overrideAccess: true,
    req,
    where: {
      user: {
        equals: owner,
      },
    },
  })

  if (totalDocs > 0) {
    throw new APIError(
      'This account already has a learner profile.',
      409,
      undefined,
      true,
    )
  }

  return data
}

/**
 * Stamps the moment onboarding was first completed.
 *
 * Written once and then left alone: the value marks when the learner finished
 * onboarding, not when they last edited a preference, so a later change to the
 * same profile must not move it.
 */
export const stampOnboardingCompletion: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
}) => {
  if (originalDoc?.onboardingCompletedAt) return data

  const candidate = (data ?? {}) as Record<string, unknown>
  const complete =
    Boolean(candidate.primarySupportLanguage) &&
    Boolean(candidate.germanLevel) &&
    Boolean(candidate.learningGoal) &&
    Boolean(candidate.practiceStyle) &&
    Boolean(candidate.dailyStudyTarget)

  if (!complete) return data

  return {
    ...candidate,
    onboardingCompletedAt: new Date().toISOString(),
  }
}
