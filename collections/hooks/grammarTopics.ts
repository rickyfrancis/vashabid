import type {
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  ValidationFieldError,
} from 'payload'

import {
  isRichTextEmpty,
  type RichTextValue,
} from '../../src/lib/payload/fields'
import {
  createPublicationIntentHook,
  createPublicationValidationHook,
  isNonEmptyText,
  nestedValueFromUpdate,
  valueFromUpdate,
} from './content'

export interface GrammarTopicPublicationInput {
  cefrLevel?: unknown
  english?: {
    explanations?: unknown
  } | null
  englishTitle?: unknown
  name?: unknown
  summary?: unknown
}

const validatePublicationContext = 'validateGrammarTopicPublication'

/** At least one of the explanations has text. */
function hasEnglishExplanation(value: unknown): boolean {
  if (!Array.isArray(value)) return false

  return value.some((row) => {
    const explanation = (row as { explanation?: unknown } | null)?.explanation
    return explanation !== null && explanation !== undefined && !isRichTextEmpty(explanation as RichTextValue)
  })
}

export function mergeGrammarTopicPublicationInput(
  data: GrammarTopicPublicationInput | undefined,
  originalDoc: GrammarTopicPublicationInput | undefined,
): GrammarTopicPublicationInput {
  const update = (data ?? {}) as Record<string, unknown>
  const original = (originalDoc ?? {}) as Record<string, unknown>

  return {
    cefrLevel: valueFromUpdate(update, original, 'cefrLevel'),
    english: {
      explanations: nestedValueFromUpdate(
        update,
        original,
        'english',
        'explanations',
      ),
    },
    englishTitle: valueFromUpdate(update, original, 'englishTitle'),
    name: valueFromUpdate(update, original, 'name'),
    summary: valueFromUpdate(update, original, 'summary'),
  }
}

export function validateGrammarTopicForPublication(
  input: GrammarTopicPublicationInput,
): ValidationFieldError[] {
  const errors: ValidationFieldError[] = []

  if (!isNonEmptyText(input.name)) {
    errors.push({
      message:
        'Enter the German grammar topic name in German identity before publishing.',
      path: 'name',
    })
  }

  if (!isNonEmptyText(input.cefrLevel)) {
    errors.push({
      message: 'Choose a CEFR level in German identity before publishing.',
      path: 'cefrLevel',
    })
  }

  if (!isNonEmptyText(input.englishTitle)) {
    errors.push({
      message: 'Enter the English title in German identity before publishing.',
      path: 'englishTitle',
    })
  }

  if (!isNonEmptyText(input.summary)) {
    errors.push({
      message: 'Summarise the topic in German identity before publishing.',
      path: 'summary',
    })
  }

  if (!hasEnglishExplanation(input.english?.explanations)) {
    errors.push({
      message:
        'Write a non-empty explanation in English support before publishing.',
      path: 'english.explanations',
    })
  }

  return errors
}

export const markGrammarTopicPublicationIntent: CollectionBeforeOperationHook =
  createPublicationIntentHook(validatePublicationContext)

export const enforceGrammarTopicPublication: CollectionBeforeValidateHook =
  createPublicationValidationHook<GrammarTopicPublicationInput>({
    collection: 'grammar-topics',
    contextKey: validatePublicationContext,
    merge: mergeGrammarTopicPublicationInput,
    validate: validateGrammarTopicForPublication,
  })
