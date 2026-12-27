import { slugField } from 'payload'
import type {
  CollectionConfig,
  Field,
  FieldAccess,
  GroupField,
  RowField,
  SelectField,
} from 'payload'

import { banglaStatuses, banglaStatusNames } from '../../content/bangla-status'
import { cefrLevels } from '../../content/cefr'
import { isAdminOrEditorField } from '../access/policies'
import { getActivePayloadUser } from '../access/values'

export { cefrLevels, type CefrLevel } from '../../content/cefr'

export const reviewTargets = [
  'german',
  'english',
  'bangla',
  'audio',
  'quiz',
] as const
export type ReviewTarget = (typeof reviewTargets)[number]

interface SlugFieldOptions {
  checkboxName?: string
  label?: string
  name?: string
  sourceField: string
}

interface CefrFieldOptions {
  name?: string
  required?: boolean
}

function reviewFieldName(target: ReviewTarget): `${ReviewTarget}Reviewed` {
  return `${target}Reviewed`
}

function reviewFieldLabel(target: ReviewTarget): string {
  return `${target[0].toUpperCase()}${target.slice(1)} reviewed`
}

export const canReadBanglaLearnerContent: FieldAccess = ({ doc, req }) => {
  const user = getActivePayloadUser(req.user)

  if (user?.role === 'admin' || user?.role === 'editor') return true

  const review = (doc as { review?: Record<string, unknown> } | undefined)
    ?.review

  return review?.banglaReviewed === true
}

export function createSlugField({
  checkboxName,
  label,
  name = 'slug',
  sourceField,
}: SlugFieldOptions): RowField {
  return slugField({
    checkboxName,
    name,
    overrides: (field) => {
      for (const candidate of field.fields) {
        if (candidate.type === 'text' && candidate.name === name && label) {
          candidate.label = label
        }
      }

      return field
    },
    position: 'sidebar',
    required: true,
    useAsSlug: sourceField,
  })
}

export function createCefrField({
  name = 'cefrLevel',
  required = true,
}: CefrFieldOptions = {}): SelectField {
  return {
    name,
    type: 'select',
    admin: {
      position: 'sidebar',
    },
    label: 'CEFR level',
    options: cefrLevels.map((level) => ({ label: level, value: level })),
    required,
  }
}

export function createEnglishLearnerFields(fields: Field[]): GroupField {
  return {
    name: 'english',
    type: 'group',
    admin: {
      hideGutter: true,
    },
    fields,
    label: 'English learner support',
  }
}

export function createBanglaLearnerFields(fields: Field[]): GroupField {
  return {
    name: 'bangla',
    type: 'group',
    access: {
      read: canReadBanglaLearnerContent,
    },
    admin: {
      hideGutter: true,
    },
    fields,
    label: 'Bangla learner support',
  }
}

export function createReviewMetadataField(
  targets: readonly ReviewTarget[] = reviewTargets,
): GroupField {
  return {
    name: 'review',
    type: 'group',
    admin: {
      position: 'sidebar',
    },
    fields: [
      ...targets.map((target): Field => ({
        name: reviewFieldName(target),
        type: 'checkbox',
        defaultValue: false,
        label: reviewFieldLabel(target),
      })),
      ...(targets.includes('bangla') ? banglaRecordFields() : []),
    ],
    label: 'Review status',
  }
}

/**
 * Written by the review hook (`createBanglaReviewHook`) on every save, read by editors and admins, typed in by nobody.
 * A restore lets a version's values through to the hook, which needs what its review was based on.
 */
const serverOnly: { create: FieldAccess; read: FieldAccess; update: FieldAccess } = {
  create: () => false,
  read: isAdminOrEditorField,
  update: ({ req }) => Boolean(req.context?.isRestoringVersion),
}

/**
 * Where the Bangla stands and who reviewed it (#43). The status is stored so
 * that the admin lists can filter by it.
 */
function banglaRecordFields(): Field[] {
  return [
    {
      name: 'banglaStillFits',
      type: 'checkbox',
      // Not stored: ticked and saved, it records the review again.
      virtual: true,
      admin: {
        condition: (data) => data?.review?.banglaStatus === 'outdated',
        description: 'The German or English changed since the review. Tick and save when the Bangla still fits.',
      },
      label: 'Bangla still fits',
    },
    {
      name: 'banglaStatus',
      type: 'select',
      access: serverOnly,
      admin: { readOnly: true },
      defaultValue: 'missing',
      // Indexed in `collections/schema-indexes.ts`, and only for the two large collections.
      label: 'Bangla status',
      options: banglaStatuses.map((status) => ({ label: banglaStatusNames[status], value: status })),
    },
    {
      name: 'banglaReviewedBy',
      type: 'relationship',
      access: serverOnly,
      admin: { allowCreate: false, allowEdit: false, readOnly: true },
      label: 'Bangla reviewed by',
      maxDepth: 1,
      relationTo: 'users',
    },
    {
      name: 'banglaReviewedAt',
      type: 'date',
      access: serverOnly,
      admin: { date: { pickerAppearance: 'dayAndTime' }, readOnly: true },
      label: 'Bangla reviewed at',
    },
    {
      name: 'banglaSourceFingerprint',
      type: 'text',
      access: serverOnly,
      admin: { hidden: true },
      label: 'Bangla source fingerprint',
    },
  ]
}

export function createSourceMetadataField(): GroupField {
  return {
    name: 'source',
    type: 'group',
    fields: [
      {
        name: 'attribution',
        type: 'text',
        label: 'Source attribution',
      },
      {
        name: 'sourceUrl',
        type: 'text',
        label: 'Source URL',
      },
      {
        name: 'licenseName',
        type: 'text',
        label: 'License name',
      },
      {
        name: 'licenseUrl',
        type: 'text',
        label: 'License URL',
      },
      {
        name: 'usageNotes',
        type: 'textarea',
        label: 'Usage notes',
      },
    ],
    label: 'Source and license',
  }
}

export const contentVersions = {
  drafts: {
    autosave: false,
    validate: false,
  },
  maxPerDoc: 50,
} satisfies Exclude<CollectionConfig['versions'], boolean | undefined>
