import type { CollectionConfig, FieldAccess } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import {
  contentVersions,
  createBanglaLearnerFields,
  createCefrField,
  createEnglishLearnerFields,
  createImportBookkeepingFields,
  createReviewMetadataField,
  createSlugField,
  createSourceMetadataField,
} from '../src/lib/payload/fields'
import {
  wordTypeNames,
  wordTypes,
  wordUsageLabelNames,
  wordUsageLabels,
} from '../src/features/words/constants'
import { detailedWordTypeNames, detailedWordTypes } from '../src/features/words/detailed-types'
import { retireOnPublish } from '../src/lib/worter-import/retired-words'
import { importedWords } from '../src/lib/worter-import/words'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import { removeWordMemoryHook } from './hooks/memory-hooks'
import { adjectiveFormFields, nounFormFields, prepositionFormFields } from './words/form-fields'
import { createEditedFlagHook } from './hooks/imported'
import { keepMeaningIDs, meaningsTab } from './words/meanings'
import { wordRelationsTab } from './words/relations'
import { wordMeasuresTab } from './words/measures'
import { mainPhraseTab } from './words/main-phrase'
import { pronunciationFields } from './words/pronunciation'
import { formsSeenField } from './words/forms-seen'
import { keepSearchIndex, searchIndexField } from './words/search-index'
import { verbFormFields } from './words/verb-fields'
import {
  enforceWordPublication,
  markWordPublicationIntent,
} from './hooks/words'

export {
  wordTypes,
  wordUsageLabels,
  type WordType,
  type WordUsageLabel,
} from '../src/features/words/constants'

export const wordLifecycleStatuses = ['active', 'archived'] as const
export type WordLifecycleStatus = (typeof wordLifecycleStatuses)[number]

export const canManageWordLifecycle: FieldAccess = isAdminField

/** Measured figures and the import key: written only by the Wörter import. */
const writtenByWorterImport: FieldAccess = () => false

const isNoun = (data: Partial<Record<string, unknown>>): boolean =>
  data.wordType === 'noun'

export const Words: CollectionConfig = {
  slug: 'words',
  access: {
    admin: canAccessAdminPanel,
    create: isAdminOrEditor,
    delete: isAdmin,
    read: publishedActiveOrEditorial,
    readVersions: isAdminOrEditor,
    update: isAdminOrEditor,
  },
  admin: {
    description:
      'Create and review German vocabulary with independent English and Bangla learner support.',
    defaultColumns: [
      'headword',
      'lemma',
      'wordType',
      'rank',
      'batch',
      'cefrLevel',
      'review.banglaStatus',
      'lifecycleStatus',
      '_status',
    ],
    useAsTitle: 'headword',
  },
  defaultSort: 'rank',
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'German identity',
          admin: {
            description:
              'Define the canonical German headword and the metadata used to classify it.',
          },
          fields: [
            {
              name: 'headword',
              type: 'text',
              admin: {
                description:
                  'How learners see the word: a noun with its article (der Termin), several forms written out (der / die / das). The locked public URL slug follows this value.',
              },
              index: true,
              label: 'Headword',
              required: true,
            },
            {
              name: 'lemma',
              type: 'text',
              admin: {
                description:
                  'The bare dictionary form without an article (Termin). Lemma and word type identify the word across Wörter imports.',
              },
              index: true,
              label: 'Lemma',
              required: true,
            },
            createSlugField({
              label: 'Public URL slug',
              sourceField: 'headword',
            }),
            {
              name: 'wordType',
              type: 'select',
              admin: {
                description:
                  'Choose the grammatical category used to reveal relevant fields and public labels.',
              },
              index: true,
              label: 'Word type',
              options: wordTypes.map((wordType) => ({
                label: wordTypeNames[wordType],
                value: wordType,
              })),
              required: true,
            },
            {
              name: 'detailedWordTypes',
              type: 'select',
              admin: {
                description:
                  'Wörter\'s German word types, where they say more than the word type: everything the word is (während: Subjunktion, Präposition) or its exact type (deshalb: Konjunktionaladverb). Leave empty otherwise.',
              },
              hasMany: true,
              label: 'Detailed word types',
              options: detailedWordTypes.map((type) => ({ label: detailedWordTypeNames[type], value: type })),
            },
            {
              name: 'duplicateWordWarning',
              type: 'ui',
              admin: {
                components: {
                  Field:
                    '/src/components/admin/words/duplicate-word-warning#DuplicateWordWarning',
                },
              },
            },
            {
              ...createCefrField(),
              admin: {
                description:
                  'Choose the earliest CEFR level at which this word should be introduced.',
                width: '50%',
              },
              index: true,
            },
            {
              name: 'cefrEstimated',
              type: 'checkbox',
              admin: {
                description:
                  'Wörter guessed this level from the rank because no curated level exists. Untick it after setting a curated level.',
                width: '50%',
              },
              defaultValue: false,
              index: true,
              label: 'Estimated CEFR level',
            },
            {
              name: 'gender',
              type: 'select',
              admin: {
                condition: isNoun,
                description:
                  'Select the definite article that identifies the noun gender.',
                width: '50%',
              },
              label: 'Noun gender',
              options: ['der', 'die', 'das'],
            },
            {
              name: 'pluralForm',
              type: 'text',
              admin: {
                condition: isNoun,
                description:
                  'Enter the complete plural form, including the article when useful.',
              },
              label: 'Plural form',
            },
            nounFormFields,
            adjectiveFormFields,
            prepositionFormFields,
            verbFormFields,
            pronunciationFields,
            {
              name: 'usageLabels',
              type: 'select',
              admin: {
                description:
                  'Choose every label that warns how the word is used (vulgar, colloquial, formal, Austrian…). Leave empty for neutral words.',
              },
              hasMany: true,
              label: 'Usage labels',
              options: wordUsageLabels.map((usageLabel) => ({
                label: wordUsageLabelNames[usageLabel],
                value: usageLabel,
              })),
            },
          ],
        },
        meaningsTab,
        {
          label: 'English support',
          admin: {
            description:
              'English meanings are required for publishing; explanations and learner mistakes add teaching context.',
          },
          fields: [
            createEnglishLearnerFields([
              {
                name: 'meanings',
                type: 'array',
                admin: {
                  description:
                    'Add at least one concise, non-empty English meaning before publishing.',
                },
                fields: [
                  {
                    name: 'meaning',
                    type: 'text',
                    required: true,
                  },
                ],
                label: 'Meanings',
              },
              {
                name: 'explanation',
                type: 'textarea',
                admin: {
                  description:
                    'Explain usage in clear language appropriate for the selected CEFR level.',
                },
              },
              {
                name: 'commonMistakes',
                type: 'array',
                fields: [
                  {
                    name: 'mistake',
                    type: 'textarea',
                    required: true,
                  },
                ],
                label: 'Common English-speaker mistakes',
              },
            ]),
          ],
        },
        {
          label: 'Bangla support',
          admin: {
            description:
              'Bangla support is optional for publishing and remains hidden publicly until Bangla review is approved.',
          },
          fields: [
            createBanglaLearnerFields([
              {
                name: 'meanings',
                type: 'array',
                fields: [
                  {
                    name: 'meaning',
                    type: 'text',
                    required: true,
                  },
                ],
                label: 'Meanings',
              },
              {
                name: 'explanation',
                type: 'textarea',
              },
              {
                name: 'pronunciationHints',
                type: 'array',
                fields: [
                  {
                    name: 'hint',
                    type: 'textarea',
                    required: true,
                  },
                ],
                label: 'Pronunciation hints',
              },
              {
                name: 'commonMistakes',
                type: 'array',
                fields: [
                  {
                    name: 'mistake',
                    type: 'textarea',
                    required: true,
                  },
                ],
                label: 'Common Bangla-speaker mistakes',
              },
              {
                name: 'romanizedHelper',
                type: 'text',
                admin: {
                  description:
                    'Optional search or onboarding aid; Bangla script remains the primary learner content.',
                },
                label: 'Romanized Bangla helper',
              },
            ]),
          ],
        },
        { ...wordMeasuresTab, fields: [...wordMeasuresTab.fields, formsSeenField] },
        wordRelationsTab,
        mainPhraseTab,
        {
          label: 'Relationships',
          admin: {
            description:
              'Connect the word to learning topics and record reusable source and licensing details.',
          },
          fields: [
            {
              name: 'topicTags',
              type: 'relationship',
              admin: {
                description:
                  "The word's topics: the Wörter import fills Wörter's topics. A tag added here makes the word an edited document, which later imports leave as it is.",
              },
              hasMany: true,
              label: 'Topic tags',
              maxDepth: 1,
              relationTo: 'topic-tags',
            },
            {
              name: 'relatedWords',
              type: 'relationship',
              admin: {
                description:
                  'Choose published vocabulary that helps learners build a useful semantic or situational connection.',
              },
              hasMany: true,
              label: 'Related words',
              maxDepth: 0,
              relationTo: 'words',
            },
            {
              ...createSourceMetadataField(),
              admin: {
                description:
                  'Record attribution, URLs, licensing, and any restrictions before reusing sourced material.',
              },
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      admin: {
        initCollapsed: false,
        position: 'sidebar',
      },
      fields: [
        {
          name: 'lifecycleStatus',
          type: 'select',
          access: {
            create: canManageWordLifecycle,
            update: canManageWordLifecycle,
          },
          admin: {
            description:
              'Archive instead of deleting: archived words disappear from public pages while versions and references remain intact.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: wordLifecycleStatuses.map((status) => ({
            label: status[0].toUpperCase() + status.slice(1),
            value: status,
          })),
          required: true,
        },
        {
          name: 'rank',
          type: 'number',
          access: {
            create: writtenByWorterImport,
            update: writtenByWorterImport,
          },
          admin: {
            description:
              "Position in Wörter's frequency list of spoken German; 1 is the most frequent word. Measured by Wörter.",
            readOnly: true,
          },
          index: true,
          label: 'Rank',
        },
        {
          name: 'batch',
          type: 'number',
          access: {
            create: writtenByWorterImport,
            update: writtenByWorterImport,
          },
          admin: {
            description: 'The group of 100 words by rank (batch 1 holds ranks 1–100).',
            readOnly: true,
          },
          index: true,
          label: 'Batch',
        },
        {
          name: 'importKey',
          type: 'text',
          access: {
            create: writtenByWorterImport,
            update: writtenByWorterImport,
          },
          admin: {
            description:
              'Lemma and part of speech: how the Wörter import recognises this word. Empty for words written in Vashabid.',
            readOnly: true,
          },
          index: true,
          label: 'Import key',
          unique: true,
        },
        ...createImportBookkeepingFields(),
        {
          ...createReviewMetadataField(),
          admin: {
            description:
              'Review flags are independent. Bangla remains hidden publicly until Bangla reviewed is enabled.',
          },
        },
        {
          name: 'localizedPreviewLinks',
          type: 'ui',
          admin: {
            components: {
              Field:
                '/src/components/admin/words/localized-preview-links#LocalizedPreviewLinks',
            },
          },
        },
      ],
      label: 'Review and publishing',
    },
    searchIndexField,
  ],
  hooks: {
    afterChange: [retireOnPublish],
    beforeOperation: [enforceEditorDrafts, markWordPublicationIntent],
    beforeChange: [keepMeaningIDs, createEditedFlagHook(importedWords), createBanglaReviewHook('words'), keepSearchIndex],
    beforeDelete: [removeWordMemoryHook],
    beforeValidate: [enforceWordPublication],
  },
  versions: contentVersions,
}
