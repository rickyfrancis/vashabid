import type { CollectionConfig, FieldAccess } from 'payload'

import {
  canAccessAdminPanel,
  isAdmin,
  isAdminField,
  isAdminOrEditor,
  publishedActiveOrEditorial,
} from '../src/lib/payload/access'
import {
  canReadBanglaLearnerContent,
  contentVersions,
  createBanglaLearnerFields,
  createCefrField,
  createEnglishLearnerFields,
  createGrammarExplanationRichTextEditor,
  createImportBookkeepingFields,
  createLearnerRichTextEditor,
  createReviewMetadataField,
  createSlugField,
  createSourceMetadataField,
} from '../src/lib/payload/fields'
import { importedGrammarTopics } from '../src/lib/worter-import/grammar-topics'
import { createBanglaReviewHook } from './hooks/bangla-review'
import { enforceEditorDrafts } from './hooks/content'
import {
  enforceGrammarTopicPublication,
  markGrammarTopicPublicationIntent,
} from './hooks/grammarTopics'
import { createEditedFlagHook } from './hooks/imported'
import { explanationCreditFields } from './source-credit-fields'

/** Measured figures and the import key: written only by the Wörter import (`overrideAccess`). */
const writtenByWorterImport: FieldAccess = () => false

export const grammarTopicLifecycleStatuses = ['active', 'archived'] as const

export const GrammarTopics: CollectionConfig = {
  slug: 'grammar-topics',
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
      "German grammar topics in Wörter's learning order, with independent English and Bangla learner support.",
    defaultColumns: ['order', 'englishTitle', 'name', 'cefrLevel', 'category', 'review.banglaStatus', 'lifecycleStatus', '_status'],
    useAsTitle: 'englishTitle',
  },
  defaultSort: 'order',
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'German identity',
          admin: {
            description:
              'Name the German pattern and summarise it before adding learner explanations.',
          },
          fields: [
            {
              name: 'name',
              type: 'text',
              admin: {
                description:
                  'The conventional German name of the topic, for example "Perfekt mit haben".',
              },
              index: true,
              label: 'German title',
              required: true,
            },
            {
              name: 'englishTitle',
              type: 'text',
              admin: {
                description: 'What English-speaking learners call it, for example "Perfekt with haben".',
              },
              label: 'English title',
              required: true,
            },
            createSlugField({
              label: 'Public URL slug',
              sourceField: 'name',
            }),
            {
              ...createCefrField(),
              admin: {
                description:
                  'Choose the earliest CEFR level at which this pattern should be taught.',
                width: '50%',
              },
              index: true,
            },
            {
              name: 'order',
              type: 'number',
              admin: {
                description: "Position in Wörter's learning order; the grammar list follows it.",
                width: '50%',
              },
              index: true,
              label: 'Learning order',
              min: 0,
            },
            {
              name: 'category',
              type: 'text',
              admin: {
                description: 'The group the topic belongs to, for example "Cases" or "Verbs: past".',
              },
              index: true,
              label: 'Category',
            },
            {
              name: 'summary',
              type: 'textarea',
              admin: {
                description:
                  'The topic in a few sentences. Learners see this before the full explanation.',
              },
              label: 'Summary',
              required: true,
            },
            {
              name: 'prerequisites',
              type: 'relationship',
              admin: {
                description: 'The topics a learner should know first.',
              },
              filterOptions: ({ id }) => (id === undefined || id === null ? true : { id: { not_equals: id } }),
              hasMany: true,
              label: 'Prerequisites',
              maxDepth: 0,
              relationTo: 'grammar-topics',
            },
            {
              name: 'rule',
              type: 'text',
              admin: {
                description: 'The name of the rule Wörter labels sentences with this topic by.',
              },
              label: 'Wörter rule',
            },
            {
              name: 'links',
              type: 'array',
              admin: {
                description: 'Outside pages that explain the topic further.',
              },
              fields: [
                { name: 'title', type: 'text', label: 'Title', required: true },
                { name: 'url', type: 'text', label: 'URL', required: true },
              ],
              label: 'Outside links',
            },
          ],
        },
        {
          label: 'English support',
          admin: {
            description:
              'A non-empty English explanation is required for publishing.',
          },
          fields: [
            createEnglishLearnerFields([
              {
                name: 'explanations',
                type: 'array',
                admin: {
                  description:
                    'Explain when and how the pattern is used, in one or more parts. Tables, short headings and lists work best.',
                },
                fields: [
                  {
                    name: 'explanation',
                    type: 'richText',
                    editor: createGrammarExplanationRichTextEditor(),
                    label: 'Explanation',
                    required: true,
                  },
                  explanationCreditFields,
                ],
                label: 'Explanations',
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
              'Bangla support is optional for publishing and stays hidden publicly until Bangla review is approved.',
          },
          fields: [
            createBanglaLearnerFields([
              {
                name: 'explanation',
                type: 'richText',
                editor: createLearnerRichTextEditor(),
                label: 'Explanation',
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
            ]),
          ],
        },
        {
          label: 'Examples',
          admin: {
            description:
              'Keep every German sentence aligned with its learner-language explanations.',
          },
          fields: [
            {
              name: 'examples',
              type: 'array',
              admin: {
                description:
                  'English is required for each example. Bangla is optional and follows the topic-level Bangla review gate.',
              },
              fields: [
                {
                  name: 'germanSentence',
                  type: 'textarea',
                  label: 'German sentence',
                  required: true,
                },
                {
                  name: 'englishExplanation',
                  type: 'textarea',
                  label: 'English explanation',
                  required: true,
                },
                {
                  name: 'banglaExplanation',
                  type: 'textarea',
                  access: {
                    read: canReadBanglaLearnerContent,
                  },
                  label: 'Bangla explanation',
                },
              ],
              label: 'Example sentences',
            },
          ],
        },
        {
          label: 'Relationships',
          admin: {
            description:
              'Connect the pattern to learning topics and the vocabulary that demonstrates it.',
          },
          fields: [
            {
              name: 'topicTags',
              type: 'relationship',
              admin: {
                description:
                  'Choose every topic under which learners should be able to discover this pattern.',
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
                  'Choose published vocabulary that demonstrates this pattern. These words link back to this topic.',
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
            create: isAdminField,
            update: isAdminField,
          },
          admin: {
            description:
              'Archive instead of deleting: archived topics disappear from public pages while versions and references remain intact.',
          },
          defaultValue: 'active',
          index: true,
          label: 'Public lifecycle',
          options: grammarTopicLifecycleStatuses.map((status) => ({
            label: status[0].toUpperCase() + status.slice(1),
            value: status,
          })),
          required: true,
        },
        {
          name: 'firstBatch',
          type: 'number',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description:
              "The first batch from which the topic's sentences use only known words. Measured by Wörter.",
            readOnly: true,
          },
          label: 'First batch',
        },
        {
          name: 'sentenceShare',
          type: 'number',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description: "Share of Wörter's sentences that use the topic. Measured by Wörter.",
            readOnly: true,
          },
          label: 'Share of sentences (%)',
        },
        {
          name: 'importKey',
          type: 'text',
          access: { create: writtenByWorterImport, update: writtenByWorterImport },
          admin: {
            description:
              "Wörter's topic id: how the Wörter import recognises this topic. Empty for topics written in Vashabid.",
            readOnly: true,
          },
          index: true,
          label: 'Import key',
          unique: true,
        },
        ...createImportBookkeepingFields(),
        {
          ...createReviewMetadataField(['german', 'english', 'bangla']),
          admin: {
            description:
              'Review flags are independent. Bangla remains hidden publicly until Bangla reviewed is enabled.',
          },
        },
      ],
      label: 'Review and publishing',
    },
  ],
  hooks: {
    beforeChange: [createEditedFlagHook(importedGrammarTopics(new Map())), createBanglaReviewHook('grammar-topics')],
    beforeOperation: [enforceEditorDrafts, markGrammarTopicPublicationIntent],
    beforeValidate: [enforceGrammarTopicPublication],
  },
  versions: contentVersions,
}
