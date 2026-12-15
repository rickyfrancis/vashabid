import type {
  CollectionBeforeDeleteHook,
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  GlobalBeforeValidateHook,
} from 'payload'

import { genders } from '../../src/features/memory-hooks/gender-scheme'
import { isNonEmptyText, nestedValueFromUpdate, valueFromUpdate } from './content'
import { imageLicenseProblem } from './image-license'
import { refuse } from './refuse'

const restoresAsDraftContext = 'memoryHookRestoredAsDraft'

/** Restoring a version as a draft publishes nothing, though the version itself says "published". */
export const markRestoredAsDraft: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  req.context[restoresAsDraftContext] = operation === 'restoreVersion' && args.draft === true
  return args
}

const languages = [
  ['english', 'English'],
  ['bangla', 'Bangla'],
] as const

/**
 * What a published memory hook needs: a keyword in one language at least, a
 * keyword for every scene, and a license name on its image. Decided by the
 * status the hook is about to have, so it holds for every way to publish; a
 * draft may lack all of it, and a hook can always be unpublished.
 */
export const enforceMemoryHookPublication: CollectionBeforeValidateHook = async ({ data, originalDoc, req }) => {
  const update = (data ?? {}) as Record<string, unknown>
  const original = (originalDoc ?? {}) as Record<string, unknown>
  if (valueFromUpdate(update, original, '_status') !== 'published') return data
  if (req.context[restoresAsDraftContext] === true) return data

  const has = (language: string, field: string) => isNonEmptyText(nestedValueFromUpdate(update, original, language, field))
  const problems = languages.flatMap(([language, name]) =>
    has(language, 'scene') && !has(language, 'keyword')
      ? [`Write the ${name} keyword this scene belongs to before publishing.`]
      : [],
  )
  if (problems.length === 0 && !languages.some(([language]) => has(language, 'keyword'))) {
    problems.push('Write a keyword in English or Bangla before publishing.')
  }

  const image = idOf(valueFromUpdate(update, original, 'image'))
  const problem = image === null ? null : await imageLicenseProblem(req, image)
  if (problem) problems.push(problem)

  if (problems.length > 0) refuse(problems.join(' '))
  return data
}

/** Saving the gender images publishes them: each image needs a license name. */
export const enforceGenderImageLicenses: GlobalBeforeValidateHook = async ({ data, originalDoc, req }) => {
  const update = (data ?? {}) as Record<string, unknown>
  const original = (originalDoc ?? {}) as Record<string, unknown>
  const images = genders
    .map((gender) => idOf(nestedValueFromUpdate(update, original, gender, 'image')))
    .filter((image) => image !== null)
    // One order for every request, so two saves never wait for each other's image.
    .sort((a, b) => Number(a) - Number(b))

  const problems = new Set<string>()
  for (const image of images) {
    const problem = await imageLicenseProblem(req, image)
    if (problem) problems.add(problem)
  }
  if (problems.size > 0) refuse([...problems].join(' '))
  return data
}

/** An image's id, whether the field holds the id or the image. */
function idOf(value: unknown): null | number | string {
  const id = value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
  return typeof id === 'number' || (typeof id === 'string' && id !== '') ? id : null
}

/** Deletes a word's editors' hook before the word itself: a hook about no word helps nobody. */
export const removeWordMemoryHook: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({
    collection: 'memory-hooks',
    overrideAccess: true,
    req,
    where: { word: { equals: id } },
  })
}
