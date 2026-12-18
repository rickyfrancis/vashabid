import { z } from 'zod'

import { examPhrasePurposes, type ExamPhrasePurpose } from '@/features/exam/phrases'

/**
 * The learning option **form cards** (#93), for learners only, off by
 * default: cards that ask forms as typed answers, up to a daily limit of new
 * ones: a verb's irregular present, and article and noun by case on pattern
 * cards (#94).
 */
export interface FormCardOptions {
  /** New form cards a day (a UTC day); each also takes one slot of the daily new-word limit. */
  dailyNewFormCardLimit: number
  formCards: boolean
}

/**
 * The learning options of review, for learners only (a visitor has no
 * review), all off by default: **shared-sentence cards** (two words being
 * learnt share a comprehensible sentence on their meaning cards) and
 * **collocation cards** (a card for a word pair, up to a daily cap of new
 * ones) of #88, and **form cards** (#93; absent: off, with the default
 * limit). With all off, review is what it was before them.
 */
export interface ReviewCardOptions extends Partial<FormCardOptions> {
  collocationCards: boolean
  /** Phrase and mistake cards (#147); present only for an account with the exam area. */
  exam?: ExamCardOptions
  /** New collocation cards a day (a UTC day); each also takes one slot of the daily new-word limit. */
  dailyNewCollocationCardLimit: number
  sharedSentenceCards: boolean
}

/**
 * The cards of the exam area (#147), for accounts with its feature: phrase cards of the purposes the learner has on (all,
 * unless they switch some off), up to a daily limit of new ones, and the learner's mistake cards.
 */
export interface ExamCardOptions {
  /** New phrase cards a day (a UTC day); each also takes one slot of the daily new-word limit. */
  dailyNewPhraseCardLimit: number
  purposesOff: ExamPhrasePurpose[]
}

export const DEFAULT_DAILY_NEW_PHRASE_CARD_LIMIT = 5
export const MAX_DAILY_NEW_PHRASE_CARD_LIMIT = 50

export const dailyNewPhraseCardLimitSchema = z.number().int().min(1).max(MAX_DAILY_NEW_PHRASE_CARD_LIMIT)

export const defaultExamCardOptions: ExamCardOptions = { dailyNewPhraseCardLimit: DEFAULT_DAILY_NEW_PHRASE_CARD_LIMIT, purposesOff: [] }

export const reviewCardOptionNames = ['sharedSentenceCards', 'collocationCards', 'formCards'] as const
export type ReviewCardOptionName = (typeof reviewCardOptionNames)[number]

export const DEFAULT_DAILY_NEW_COLLOCATION_CARD_LIMIT = 5
export const MAX_DAILY_NEW_COLLOCATION_CARD_LIMIT = 50

export const dailyNewCollocationCardLimitSchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_DAILY_NEW_COLLOCATION_CARD_LIMIT)

export const DEFAULT_DAILY_NEW_FORM_CARD_LIMIT = 5
export const MAX_DAILY_NEW_FORM_CARD_LIMIT = 50

export const dailyNewFormCardLimitSchema = z.number().int().min(1).max(MAX_DAILY_NEW_FORM_CARD_LIMIT)

export const defaultReviewCardOptions: ReviewCardOptions = {
  collocationCards: false,
  dailyNewCollocationCardLimit: DEFAULT_DAILY_NEW_COLLOCATION_CARD_LIMIT,
  sharedSentenceCards: false,
}

/** What the learner profile stores of them. */
export interface StoredReviewCardOptions {
  collocationCards?: boolean | null
  dailyNewCollocationCardLimit?: number | null
  sharedSentenceCards?: boolean | null
}

/** A learner profile's review card options; anything unset or invalid reads as the default. */
export function profileReviewCardOptions(profile: StoredReviewCardOptions): ReviewCardOptions {
  const cap = dailyNewCollocationCardLimitSchema.safeParse(profile.dailyNewCollocationCardLimit)
  return {
    collocationCards: profile.collocationCards === true,
    dailyNewCollocationCardLimit: cap.success ? cap.data : DEFAULT_DAILY_NEW_COLLOCATION_CARD_LIMIT,
    sharedSentenceCards: profile.sharedSentenceCards === true,
  }
}

/** What the learner profile stores of the form card option. */
export type StoredFormCardOptions = { [Field in keyof FormCardOptions]?: FormCardOptions[Field] | null }

/** A learner profile's form card option (#93); anything unset or invalid reads as the default. */
export function profileFormCardOptions(profile: StoredFormCardOptions): FormCardOptions {
  const limit = dailyNewFormCardLimitSchema.safeParse(profile.dailyNewFormCardLimit)
  return {
    dailyNewFormCardLimit: limit.success ? limit.data : DEFAULT_DAILY_NEW_FORM_CARD_LIMIT,
    formCards: profile.formCards === true,
  }
}

/** The settings form's review card options; the cap is absent while its field is disabled (collocation cards off). */
export type ReviewCardOptionsInput = Omit<ReviewCardOptions, 'dailyNewCollocationCardLimit'> & {
  dailyNewCollocationCardLimit?: number
}

export const reviewCardOptionsInputSchema = z.object({
  collocationCards: z.boolean(),
  dailyNewCollocationCardLimit: dailyNewCollocationCardLimitSchema.optional(),
  dailyNewFormCardLimit: dailyNewFormCardLimitSchema.optional(),
  formCards: z.boolean().optional(),
  sharedSentenceCards: z.boolean(),
})

/** A limit as the form posts it: a whole number, else the text as it is, which no limit's schema takes. */
const postedLimit = (value: FormDataEntryValue) =>
  typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value

/**
 * Reads the settings form: a checked box posts `on`; the cap (1 to 50) is
 * posted only while its field is enabled. Undefined when the cap is invalid.
 */
export function reviewCardOptionsFromForm(formData: FormData): ReviewCardOptionsInput | undefined {
  const cap = formData.get('dailyNewCollocationCardLimit')
  const result = reviewCardOptionsInputSchema.safeParse({
    collocationCards: formData.get('collocationCards') === 'on',
    ...(cap === null ? {} : { dailyNewCollocationCardLimit: postedLimit(cap) }),
    sharedSentenceCards: formData.get('sharedSentenceCards') === 'on',
  })
  return result.success ? result.data : undefined
}

const formCardOptionsInputSchema = z.object({
  dailyNewFormCardLimit: dailyNewFormCardLimitSchema.optional(),
  formCards: z.boolean(),
})

/** The form card option (#93) read from the settings form, like `reviewCardOptionsFromForm`. */
export function formCardOptionsFromForm(
  formData: FormData,
): (Pick<FormCardOptions, 'formCards'> & Partial<FormCardOptions>) | undefined {
  const limit = formData.get('dailyNewFormCardLimit')
  const result = formCardOptionsInputSchema.safeParse({
    ...(limit === null ? {} : { dailyNewFormCardLimit: postedLimit(limit) }),
    formCards: formData.get('formCards') === 'on',
  })
  return result.success ? result.data : undefined
}

/** What the learner profile stores of the phrase card options (#147). */
export interface StoredExamCardOptions {
  dailyNewPhraseCardLimit?: null | number
  phrasePurposesOff?: null | string[]
}

const isPurpose = (value: unknown): value is ExamPhrasePurpose => (examPhrasePurposes as readonly unknown[]).includes(value)

/** A learner profile's phrase card options; anything unset or invalid reads as the default. */
export function profileExamCardOptions(profile: StoredExamCardOptions): ExamCardOptions {
  const limit = dailyNewPhraseCardLimitSchema.safeParse(profile.dailyNewPhraseCardLimit)
  return {
    dailyNewPhraseCardLimit: limit.success ? limit.data : DEFAULT_DAILY_NEW_PHRASE_CARD_LIMIT,
    purposesOff: (profile.phrasePurposesOff ?? []).filter(isPurpose),
  }
}

const examCardOptionsInputSchema = z.object({
  dailyNewPhraseCardLimit: dailyNewPhraseCardLimitSchema,
  phrasePurposesOn: z.array(z.enum(examPhrasePurposes)),
})

/**
 * The phrase card options (#147) read from the settings form, as the profile stores them: each purpose's box posts
 * `phrasePurpose` with its purpose while it is checked. Undefined when the limit or a purpose is invalid.
 */
export function examCardOptionsFromForm(formData: FormData): Required<StoredExamCardOptions> | undefined {
  const result = examCardOptionsInputSchema.safeParse({
    dailyNewPhraseCardLimit: postedLimit(formData.get('dailyNewPhraseCardLimit') ?? ''),
    phrasePurposesOn: formData.getAll('phrasePurpose'),
  })
  if (!result.success) return undefined
  const on = new Set<string>(result.data.phrasePurposesOn)
  return {
    dailyNewPhraseCardLimit: result.data.dailyNewPhraseCardLimit,
    phrasePurposesOff: examPhrasePurposes.filter((purpose) => !on.has(purpose)),
  }
}
