import { sql } from '@payloadcms/db-postgres/drizzle'
import {
  AuthenticationError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeLoginHook,
  type CollectionBeforeOperationHook,
  type CollectionBeforeValidateHook,
  type ValidationFieldError,
  type Where,
} from 'payload'
import { APIError, ValidationError } from 'payload'

import { mayBeInvited, type LinkKind } from '../../src/features/account-links/kinds'
import { accountData, namesUser } from '../../src/features/account/account-data'
import {
  SIGNUP_RATE_LIMIT,
  SIGNUP_RATE_LIMIT_WINDOW_MS,
} from '../../src/features/auth/constants'
import {
  parseSignup,
  type AuthFieldErrors,
} from '../../src/features/auth/validation'
import { speakingFiles } from '../../src/features/exam-area/speaking/practice/files'
import { letterPhotoFiles } from '../../src/features/exam-area/writing/handwriting/files'
import { VoiceSampleFiles } from '../../src/features/voice-samples/files'
import { getActivePayloadUser } from '../../src/lib/payload/access/values'
import { lockUser } from '../../src/lib/payload/deleted-users'
import { isSignupOpen } from '../../src/lib/private-installation'
import { documentLockKey, lockDocumentInRequest, transactionOf } from '../../src/lib/worter-import/conflict-lock'
import {
  SlidingWindowRateLimiter,
  oncePerProcess,
  positiveIntFromEnv,
  resolveClientKey,
} from '../../src/lib/rate-limit'

/**
 * Marks a write as coming from the seed script rather than from a request.
 * See `forceLearnerDefaults` for why this cannot be forged over HTTP.
 */
export const SEED_CONTEXT_FLAG = 'vashabidSeed'

interface UserHookData {
  id: number | string
  role?: 'admin' | 'editor' | 'learner' | null
  accountStatus?: 'active' | 'suspended' | null
}

/**
 * Refuses every new account but those an admin or the seed makes, unless the site takes sign-ups (#130).
 *
 * A hook, not only `canCreateUsers`: every way to make an account ends in this operation, also those that pass access
 * control by, such as Payload's endpoint for the first account of an empty site.
 */
export const refuseClosedSignup: CollectionBeforeOperationHook = ({ args, context, operation, req }) => {
  if (operation !== 'create' || isSignupOpen() || context?.[SEED_CONTEXT_FLAG] === true) return args
  if (getActivePayloadUser(req.user)?.role === 'admin') return args

  throw new APIError('Accounts on this site are by invitation.', 403, null, true)
}

/**
 * Process-wide limiter for anonymous signups. Exported as a factory so tests
 * can build an isolated instance with an injected clock rather than depending
 * on this shared one.
 */
export function createSignupRateLimiter(
  now?: () => number,
): SlidingWindowRateLimiter {
  return new SlidingWindowRateLimiter(
    {
      limit: positiveIntFromEnv(
        process.env.SIGNUP_RATE_LIMIT,
        SIGNUP_RATE_LIMIT,
      ),
      windowMs: positiveIntFromEnv(
        process.env.SIGNUP_RATE_LIMIT_WINDOW_MS,
        SIGNUP_RATE_LIMIT_WINDOW_MS,
      ),
    },
    now,
  )
}

const sharedSignupLimiter = oncePerProcess('sign-ups', () => createSignupRateLimiter())

/**
 * Rate-limits anonymous account creation.
 *
 * Lives in `beforeOperation` so an abusive request is refused before any field
 * work or password hashing happens, and is a *collection* hook rather than
 * server-action code so Payload's public `POST /api/users` is covered by the
 * same limit. Editorial users are exempt: they create accounts from the admin
 * panel.
 */
export function createSignupRateLimitHook(
  limiter: Pick<SlidingWindowRateLimiter, 'consume'> = sharedSignupLimiter,
): CollectionBeforeOperationHook {
  return ({ args, operation, req }) => {
    if (operation !== 'create') return args
    if (getActivePayloadUser(req.user)) return args

    const { allowed, retryAfterMs } = limiter.consume(
      resolveClientKey(req.headers),
    )

    if (!allowed) {
      throw new APIError(
        'Too many signup attempts. Please try again later.',
        429,
        { retryAfterSeconds: Math.ceil(retryAfterMs / 1000) },
        true,
      )
    }

    return args
  }
}

export const enforceSignupRateLimit = createSignupRateLimitHook()

/** Maps the shared schema's field keys onto the stored field paths. */
const storedPaths: Record<string, string> = {
  displayName: 'displayName',
  email: 'email',
  password: 'password',
  uiLocale: 'uiLocale',
}

const validationMessages: Record<string, string> = {
  errorDisplayNameTooLong: 'Choose a shorter display name.',
  errorDisplayNameTooShort: 'Enter a display name.',
  errorEmailInvalid: 'Enter a valid email address.',
  errorPasswordTooLong: 'Choose a shorter password.',
  errorPasswordTooShort: 'Choose a longer password.',
  errorSubmissionInvalid: 'This value is not valid.',
}

function toValidationErrors(
  fieldErrors: AuthFieldErrors,
): ValidationFieldError[] {
  return Object.entries(fieldErrors).map(([field, key]) => ({
    message: validationMessages[key] ?? 'This value is not valid.',
    path: storedPaths[field] ?? field,
  }))
}

/**
 * Re-validates an anonymous signup against the shared schema.
 *
 * The public form already validates, but a direct `POST /api/users` does not,
 * and Payload has no way to close that endpoint per collection. Running the
 * same schema here is what makes the two paths equivalent — in particular the
 * password minimum, which Payload does not enforce on its own.
 */
export const enforceSignupSubmission: CollectionBeforeValidateHook = ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data
  // An authenticated editorial user is creating an account through the admin
  // panel, where the admin form's own rules apply.
  if (getActivePayloadUser(req.user)) return data

  const candidate = (data ?? {}) as Record<string, unknown>
  const result = parseSignup({
    displayName: candidate.displayName,
    email: candidate.email,
    password: candidate.password,
    uiLocale: candidate.uiLocale ?? 'en',
  })

  if (!result.success) {
    throw new ValidationError({
      collection: 'users',
      errors: toValidationErrors(result.fieldErrors),
      req,
    })
  }

  return data
}

/**
 * Forces every self-registered account to be an ordinary active learner.
 *
 * Field access already strips an injected `role` or `accountStatus` for an
 * anonymous caller — and because collection `beforeValidate` runs *after* the
 * field pass, this hook sets the trusted value rather than racing the
 * attacker's. It is the belt to field access's braces.
 *
 * This is also what replaces the old `promoteFirstUser`. That hook made the
 * first account created on an empty database an admin, which was harmless while
 * `create` was admin-only and an privilege-escalation hazard the moment signup
 * became public. Admins are now provisioned explicitly by `pnpm seed`.
 */
export const forceLearnerDefaults: CollectionBeforeValidateHook = ({
  data,
  context,
  operation,
  req,
}) => {
  if (operation !== 'create') return data
  // Trusted local tooling — the seeder — declares itself through `req.context`,
  // which `createPayloadRequest` hardcodes to `{}` for every REST request. A
  // network client therefore cannot set this flag, which is what makes it a safe
  // way to let the seeder mint the admin that nothing else may.
  if (context?.[SEED_CONTEXT_FLAG] === true) return data

  const actor = getActivePayloadUser(req.user)

  if (actor?.role === 'admin') return data

  return {
    ...(data ?? {}),
    accountStatus: 'active',
    addressConfirmed: false,
    exams: [],
    features: [],
    role: 'learner',
  }
}

/** Editors and admins are made by an admin or the seed, who know whose address it is. Runs after `forceLearnerDefaults`. */
export const confirmEditorialAddress: CollectionBeforeValidateHook = ({ data, operation }) =>
  operation === 'create' && (data?.role === 'admin' || data?.role === 'editor') ? { ...data, addressConfirmed: true } : data

/**
 * A new address is not confirmed, whoever sets it, and no open link to the old one works any more. A new password ends
 * the open reset link: whoever asked for it may be why the password was changed. It ends the invitation too: the account
 * has a password its holder knows now. So does what makes an account one that nobody can be invited to: otherwise the
 * link would work again once that is undone (#130).
 *
 * The account is locked first, as everything that changes its links does.
 */
export const endOpenLinks: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update') return data

  const address = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : null)
  const moved = address(data.email) !== null && address(data.email) !== address(originalDoc.email)
  const before = { accountStatus: originalDoc.accountStatus, addressConfirmed: originalDoc.addressConfirmed }
  const uninvited = mayBeInvited(before) && !mayBeInvited({
    accountStatus: data.accountStatus ?? before.accountStatus,
    addressConfirmed: data.addressConfirmed ?? before.addressConfirmed,
  })
  if (!moved && !data.password && !uninvited) return data

  await lockUser(req, originalDoc.id, 'update')
  const own: Where = { user: { equals: originalDoc.id } }
  const ended: LinkKind[] = data.password ? ['reset-password', 'invitation'] : ['invitation']
  await req.payload.db.deleteMany({
    collection: 'account-links',
    req,
    where: moved ? own : { and: [own, { kind: { in: ended } }] },
  })
  return moved ? { ...data, addressConfirmed: false } : data
}

/** The name of the refusal below; an error loses its prototype across module boundaries. */
export const LAST_ADMIN_ERROR = 'LastAdmin'

/**
 * Refuses to delete the last active admin, alone or among others, whoever asks.
 * Before the operation, so that nothing has started: a bulk delete commits what
 * it did for a document its later hooks refuse, and Payload deletes the
 * preferences of every selected user, refused or not.
 *
 * Admins leaving at once wait for each other here until the transaction ends.
 */
export const keepLastAdmin: CollectionBeforeOperationHook = async ({ args, operation, overrideAccess, req }) => {
  if (operation !== 'delete') return
  // Payload checks access after this. Whoever may not delete must not learn from the answer whom they selected.
  if (!overrideAccess && getActivePayloadUser(req.user)?.role !== 'admin') return
  const { id, where } = args as { id?: number | string; where?: Where }
  const selected: undefined | Where = id === undefined ? where : { id: { equals: id } }
  if (!selected) return

  const activeAdmins: Where = { and: [{ role: { equals: 'admin' } }, { accountStatus: { equals: 'active' } }] }
  const count = async (which: Where) =>
    (await req.payload.count({ collection: 'users', overrideAccess, req, where: which })).totalDocs
  const leaving = () => count({ and: [activeAdmins, selected] })

  if ((await leaving()) === 0) return
  await lockDocumentInRequest(req.payload, req, documentLockKey('users:active-admins'))
  // Again: another one may have left while this waited.
  const admins = await count(activeAdmins)
  if (admins === 0 || (await leaving()) < admins) return

  const refusal = new APIError('This is the last active admin. Make another account an admin first.', 403, null, true)
  refusal.name = LAST_ADMIN_ERROR
  throw refusal
}

/**
 * Removes what belongs to an account (`accountData`) before the account itself
 * is deleted, whoever deletes it. The feedback it sent stays, without the
 * sender and the address they gave.
 *
 * The generated foreign keys are `ON DELETE set null` against `NOT NULL`
 * columns, so a delete would fail on the constraint rather than cascade. It
 * must run before the user row goes: in `afterDelete` Postgres has already
 * refused the delete. Admins can own vocabulary too (anyone signed in can add
 * a word). Doing it in a hook rather than by hand-editing the migration keeps
 * the behaviour identical on the schema-push path used in development and the
 * migration path used in production.
 *
 * One statement per collection, not one per document: a learner can have tens
 * of thousands of review log entries. `req` puts them in the transaction of
 * the delete: if that is rolled back, the rows come back with it. The user is
 * locked first, so no row is added behind the delete's back.
 *
 * The files of voice samples, of speaking practice (#149) and the photos of letters (#157) go last, when only the user row is left to delete: one that
 * can't be removed must not keep the account, and the hourly clean-up finds it as a file without a row.
 */
export const removeAccountData: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await lockUser(req, id, 'delete')
  // Only by its sender: an address is no proof of who wrote a report, as nobody has to own the one they sign up with.
  const database = await transactionOf(req.payload, req)
  await database?.execute(
    sql`UPDATE "feedback" SET "sender_id" = NULL, "email" = NULL WHERE "sender_id" = ${id}`,
  )
  const { docs: voiceSamples } = await req.payload.db.find<{ file: string }>({
    collection: 'voice-samples',
    pagination: false,
    req,
    where: { learner: { equals: id } },
  })
  const { docs: recordings } = await req.payload.db.find<{ file: null | string }>({
    collection: 'exam-recordings',
    pagination: false,
    req,
    where: { learner: { equals: id } },
  })
  const { docs: photos } = await req.payload.db.find<{ file: string }>({
    collection: 'exam-letter-photos',
    pagination: false,
    req,
    where: { learner: { equals: id } },
  })
  for (const data of accountData) {
    await req.payload.db.deleteMany({ collection: data.collection, req, where: namesUser(data, id) })
  }
  const files = new VoiceSampleFiles()
  for (const { file } of voiceSamples) await files.remove(file)
  const spoken = speakingFiles()
  for (const { file } of recordings) if (file) await spoken.remove(file)
  const photoFiles = letterPhotoFiles()
  for (const { file } of photos) await photoFiles.remove(file)
}

export const rejectSuspendedLogin: CollectionBeforeLoginHook<
  UserHookData
> = ({ req, user }) => {
  if (user.accountStatus !== 'active') {
    throw new AuthenticationError(req.t)
  }

  return user
}
