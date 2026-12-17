import type { Condition, Field, FieldAccess } from 'payload'

import { isAdjectivePattern } from '../src/features/learning/adjective-patterns'
import { schedulerCardStates, type SchedulerCardState } from '../src/features/learning/scheduler'

const stateLabels: Record<SchedulerCardState, string> = {
  learning: 'Learning',
  new: 'New',
  relearning: 'Relearning',
  review: 'Review',
}

const number = (name: string, label: string, description: string): Field => ({
  name,
  type: 'number',
  admin: { description, width: '25%' },
  label,
  required: true,
})

/**
 * What a pattern card (#94) asks, on the card and on its review log entries:
 * the pattern by its key (`src/features/learning/patterns.ts`, an open set, so
 * no enum) and the noun it asks with, for an adjective's ending (#95) the
 * adjective too. Written by the review, never by hand.
 */
export function patternFields({
  access,
  isPattern,
  nounDescription,
}: {
  access?: { create: FieldAccess; update: FieldAccess }
  isPattern: Condition
  nounDescription: string
}): Field[] {
  return [
    {
      type: 'row',
      fields: [
        {
          name: 'pattern',
          type: 'text',
          access,
          admin: { condition: isPattern, description: 'The grammar pattern, such as article:dative:definite:feminine.', width: '33%' },
          label: 'Pattern',
          required: true,
        },
        {
          name: 'noun',
          type: 'relationship',
          access,
          admin: { condition: isPattern, description: nounDescription, width: '33%' },
          hasMany: false,
          label: 'Noun',
          maxDepth: 0,
          relationTo: 'words',
          required: true,
        },
        {
          name: 'adjective',
          type: 'relationship',
          access,
          admin: {
            condition: (data) => isAdjectivePattern(String(data?.pattern ?? '')),
            description: 'The adjective, beside the noun, where the pattern is an adjective ending.',
            width: '33%',
          },
          hasMany: false,
          label: 'Adjective',
          maxDepth: 0,
          relationTo: 'words',
          required: true,
        },
      ],
    },
  ]
}

/**
 * A review card's FSRS state (the scheduler provider's `SchedulerState`), as
 * the card holds it and as a review log entry records it before and after an
 * answer. Written by the review, never by hand.
 */
export function schedulerStateFields({ indexDue = false } = {}): Field[] {
  return [
    {
      type: 'row',
      fields: [
        {
          name: 'due',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime' }, width: '25%' },
          index: indexDue,
          label: 'Due',
          required: true,
        },
        {
          name: 'state',
          type: 'select',
          admin: { width: '25%' },
          label: 'State',
          options: schedulerCardStates.map((value) => ({ label: stateLabels[value], value })),
          required: true,
        },
        {
          name: 'lastReview',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime' }, width: '25%' },
          label: 'Last review',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        number('stability', 'Stability', 'Days until recall drops to 90 %.'),
        number('difficulty', 'Difficulty', 'FSRS difficulty, 1–10.'),
        number('elapsedDays', 'Elapsed days', 'Days between the two latest reviews.'),
        number('scheduledDays', 'Scheduled days', 'Days from the latest review to the due date.'),
      ],
    },
    {
      type: 'row',
      fields: [
        number('reps', 'Reviews', 'How many times the card was answered.'),
        number('lapses', 'Lapses', 'How many times a card in review was forgotten.'),
        number('learningStep', 'Learning step', 'The current (re)learning step.'),
      ],
    },
  ]
}
