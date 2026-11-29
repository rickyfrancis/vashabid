import { z } from 'zod'

/**
 * The learning options (ADR 0004: options, never gates), in the order
 * onboarding and settings offer them. The first four are recommended; hiding
 * vulgar and offensive words is the learner's own call.
 */
export const learningOptionNames = [
  'batchPath',
  'comprehensibleInput',
  'grammarPath',
  'coverageTracking',
  'hideVulgarAndOffensiveWords',
] as const

export type LearningOptionName = (typeof learningOptionNames)[number]
export type LearningOptions = Record<LearningOptionName, boolean>

export const recommendedLearningOptionNames: readonly LearningOptionName[] = [
  'batchPath',
  'comprehensibleInput',
  'grammarPath',
  'coverageTracking',
]

/** A batch number is a positive whole number; Wörter has about 150. */
export const MAX_BATCH = 9999

/** New words fed into review per day (spec #15), unless the learner chooses otherwise. */
export const DEFAULT_DAILY_NEW_WORD_LIMIT = 20
export const MAX_DAILY_NEW_WORD_LIMIT = 200

export const dailyNewWordLimitSchema = z.number().int().min(1).max(MAX_DAILY_NEW_WORD_LIMIT)

/** A learner profile's daily new-word limit; unset or invalid reads as the default. */
export function profileDailyNewWordLimit(profile: { dailyNewWordLimit?: number | null }): number {
  const parsed = dailyNewWordLimitSchema.safeParse(profile.dailyNewWordLimit)
  return parsed.success ? parsed.data : DEFAULT_DAILY_NEW_WORD_LIMIT
}

/**
 * The one parsed shape of a learner's learning options and batch, shared by
 * the visitor cookie, the learner profile and the server actions. `batch` is
 * the visitor's current batch, or the learner's starting batch.
 */
export const learningSetupSchema = z.object({
  batch: z.number().int().min(1).max(MAX_BATCH),
  options: z.object({
    batchPath: z.boolean(),
    comprehensibleInput: z.boolean(),
    coverageTracking: z.boolean(),
    grammarPath: z.boolean(),
    hideVulgarAndOffensiveWords: z.boolean(),
  }),
})

export type LearningSetup = z.infer<typeof learningSetupSchema>

function optionsWith(on: readonly LearningOptionName[]): LearningOptions {
  return Object.fromEntries(
    learningOptionNames.map((name) => [name, on.includes(name)]),
  ) as LearningOptions
}

/** The plain view: what a profile created without onboarding stores. */
export const defaultLearningSetup: LearningSetup = {
  batch: 1,
  options: optionsWith([]),
}

/** What onboarding offers pre-checked. */
export const recommendedLearningSetup: LearningSetup = {
  batch: 1,
  options: optionsWith(recommendedLearningOptionNames),
}

export const LEARNING_OPTIONS_COOKIE = 'vashabid_learning_options'
export const LEARNING_OPTIONS_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

/**
 * The cookie value: one digit per option in `learningOptionNames` order, a dot,
 * then the batch (`11110.3`). Short and cookie-safe, so nothing needs encoding.
 */
export function learningSetupCookieValue(setup: LearningSetup): string {
  const flags = learningOptionNames
    .map((name) => (setup.options[name] ? '1' : '0'))
    .join('')

  return `${flags}.${setup.batch}`
}

/** A missing, malformed or out-of-range cookie reads as no cookie. */
export function parseLearningSetupCookie(
  value: string | null | undefined,
): LearningSetup | undefined {
  const match = /^([01]{5})\.(\d{1,5})$/.exec(value ?? '')
  if (!match) return undefined

  const flags = match[1]
  const result = learningSetupSchema.safeParse({
    batch: Number(match[2]),
    options: Object.fromEntries(
      learningOptionNames.map((name, index) => [name, flags[index] === '1']),
    ),
  })

  return result.success ? result.data : undefined
}

export function serializeLearningSetupCookie(
  setup: LearningSetup,
  secure = false,
): string {
  const attributes = [
    `${LEARNING_OPTIONS_COOKIE}=${learningSetupCookieValue(setup)}`,
    `Max-Age=${LEARNING_OPTIONS_COOKIE_MAX_AGE}`,
    'Path=/',
    'SameSite=Lax',
  ]

  if (secure) attributes.push('Secure')

  return attributes.join('; ')
}

/**
 * Which learning options a request renders with: the account's, then the
 * cookie's, then the plain view. The same precedence as the support mode: a
 * learner's stored options follow them between devices; the cookie only
 * describes this browser.
 */
export function resolveLearningSetup(
  cookieValue: string | null | undefined,
  account?: LearningSetup | null,
): LearningSetup {
  return account ?? parseLearningSetupCookie(cookieValue) ?? defaultLearningSetup
}

/**
 * Reads the options form of onboarding and settings: a checked box posts
 * `on`, an unchecked one posts nothing.
 */
export function learningSetupFromForm(
  formData: FormData,
): LearningSetup | undefined {
  const batch = formData.get('batch')
  const result = learningSetupSchema.safeParse({
    batch:
      typeof batch === 'string' && /^\d+$/.test(batch) ? Number(batch) : batch,
    options: Object.fromEntries(
      learningOptionNames.map((name) => [name, formData.get(name) === 'on']),
    ),
  })

  return result.success ? result.data : undefined
}

/** What the learner profile stores: the options group and the starting batch. */
export interface StoredLearningOptions {
  learningOptions?: Partial<Record<LearningOptionName, boolean | null>> | null
  startingBatch?: number | null
}

/** A learner profile's learning options; anything unset reads as the plain view. */
export function profileLearningSetup(profile: StoredLearningOptions): LearningSetup {
  const stored = profile.learningOptions ?? {}
  const batch = profile.startingBatch

  return {
    batch:
      typeof batch === 'number' && Number.isInteger(batch) && batch >= 1
        ? batch
        : defaultLearningSetup.batch,
    options: Object.fromEntries(
      learningOptionNames.map((name) => [name, stored[name] === true]),
    ) as LearningOptions,
  }
}
