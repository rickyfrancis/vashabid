import type { CollectionBeforeChangeHook, Validate } from 'payload'

import { isWorterImport } from '../../src/lib/worter-import/context'
import { valueFromUpdate } from './content'

/**
 * Keeps the stored "has recording" flag current on every save, so the admin
 * list can filter examples by whether they have a recording link.
 */
export const setHasRecording: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const recordingUrl = valueFromUpdate(data, originalDoc ?? {}, 'recordingUrl')
  return {
    ...data,
    hasRecording: typeof recordingUrl === 'string' && recordingUrl.trim().length > 0,
  }
}

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
}

/**
 * An example's meaning must be one of its word's meanings (or none). The
 * Wörter import is not checked: prepare derives the ids from the same senses
 * as the word's meanings, and a read per example would slow the import down.
 */
export const validateExampleMeaning: Validate = async (value, { data, req, siblingData }) => {
  if (typeof value !== 'string' || value.trim() === '') return true
  if (isWorterImport(req.context)) return true

  const wordID = relationshipID(
    (siblingData as Record<string, unknown> | undefined)?.word ??
      (data as Record<string, unknown> | undefined)?.word,
  )
  if (typeof wordID !== 'number' && typeof wordID !== 'string') {
    return 'Pick the example’s word before its meaning.'
  }
  const word = await req.payload.findByID({
    collection: 'words',
    depth: 0,
    draft: true,
    id: wordID,
    overrideAccess: true,
    req,
    select: { meanings: true },
  })
  const meaningIDs = (word?.meanings ?? []).map((meaning) => meaning.meaningId)
  return meaningIDs.includes(value) ? true : 'Pick one of the meanings of the example’s word.'
}
