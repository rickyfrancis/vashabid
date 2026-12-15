import type {
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  CollectionSlug,
  ValidationFieldError,
} from 'payload'
import { Forbidden, ValidationError } from 'payload'

import { getActivePayloadUser } from '../../src/lib/payload/access/values'
import { isWorterImport } from '../../src/lib/worter-import/context'

/**
 * Whether a save only writes a draft version, so that the public document and
 * its status stay as they are. The one answer behind the editors' rule and the
 * publication checks.
 *
 * A draft request alone does not say so: the status in the data, or Payload's
 * options to publish or unpublish one or all locales, can still change the
 * public document or its version history.
 */
function savesOnlyDraft(args: object): boolean {
  const {
    data,
    draft,
    publishAllLocales,
    publishSpecificLocale,
    unpublishAllLocales,
  } = args as {
    data?: { _status?: unknown }
    draft?: boolean
    publishAllLocales?: boolean
    publishSpecificLocale?: string
    unpublishAllLocales?: boolean
  }

  return (
    draft === true &&
    data?._status !== 'published' &&
    !publishAllLocales &&
    !publishSpecificLocale &&
    !unpublishAllLocales
  )
}

/** Editors save drafts; what visitors see changes only when an admin publishes. */
export const enforceEditorDrafts: CollectionBeforeOperationHook = ({
  args,
  operation,
  overrideAccess,
  req,
}) => {
  if (overrideAccess) return args

  const user = getActivePayloadUser(req.user)

  if (
    user?.role === 'editor' &&
    (operation === 'create' ||
      operation === 'update' ||
      operation === 'restoreVersion') &&
    !savesOnlyDraft(args)
  ) {
    throw new Forbidden(req.t)
  }

  return args
}

export function isNonEmptyText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

/**
 * Reads a field from an update, falling back to the stored document.
 *
 * `Object.hasOwn` matters here: a partial update that omits a field must keep
 * the stored value instead of treating it as cleared.
 */
export function valueFromUpdate(
  data: Record<string, unknown>,
  originalDoc: Record<string, unknown>,
  field: string,
): unknown {
  return Object.hasOwn(data, field) ? data[field] : originalDoc[field]
}

/**
 * Same fallback rule, one level deeper, for values inside a learner-support
 * group such as `english.meanings` or `english.explanation`.
 */
export function nestedValueFromUpdate(
  data: Record<string, unknown>,
  originalDoc: Record<string, unknown>,
  group: string,
  field: string,
): unknown {
  const storedGroup = originalDoc[group] as
    | Record<string, unknown>
    | null
    | undefined

  if (!Object.hasOwn(data, group)) return storedGroup?.[field]

  const incoming = data[group]
  if (incoming === null || typeof incoming !== 'object') return undefined

  return Object.hasOwn(incoming, field)
    ? (incoming as Record<string, unknown>)[field]
    : storedGroup?.[field]
}

/**
 * Records whether the current write may publish (`savesOnlyDraft`).
 *
 * `versions.drafts.validate` is `false` so drafts may be incomplete. How a
 * save was requested is only known in `beforeOperation`, so the answer is
 * stashed on `req.context` for the matching `beforeValidate` hook, which also
 * knows the status the document is about to have.
 */
export function createPublicationIntentHook(
  contextKey: string,
): CollectionBeforeOperationHook {
  return ({ args, operation, req }) => {
    if (
      operation === 'create' ||
      operation === 'update' ||
      operation === 'restoreVersion'
    ) {
      req.context[contextKey] = !savesOnlyDraft(args)
    }

    return args
  }
}

export function createPublicationValidationHook<TInput>({
  collection,
  contextKey,
  merge,
  validate,
}: {
  collection: CollectionSlug
  contextKey: string
  merge: (data?: TInput, originalDoc?: TInput) => TInput
  validate: (input: TInput) => ValidationFieldError[]
}): CollectionBeforeValidateHook {
  return ({ data, originalDoc, req }) => {
    if (req.context[contextKey] !== true) return data
    // Payload has filled in the status the document is about to have: an
    // unpublish, or a save that leaves a draft, publishes nothing.
    if ((data as { _status?: unknown } | undefined)?._status === 'draft') {
      return data
    }
    // Imported Wörter content counts as reviewed (ADR 0005).
    if (isWorterImport(req.context)) return data

    const errors = validate(merge(data as TInput, originalDoc as TInput))

    if (errors.length > 0) {
      throw new ValidationError({
        collection,
        errors,
        id: originalDoc?.id,
        req,
      })
    }

    return data
  }
}
