import type {
  AccessArgs,
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  Field,
  PayloadRequest,
} from 'payload'
import { Forbidden, ValidationError } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import { GrammarTopics } from '../../../collections/GrammarTopics'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import {
  enforceGrammarTopicPublication,
  markGrammarTopicPublicationIntent,
  mergeGrammarTopicPublicationInput,
  validateGrammarTopicForPublication,
} from '../../../collections/hooks/grammarTopics'
import { richTextParagraphs } from './fields'
import type { AccountStatus, UserRole } from './access'
import { importFingerprint } from '../worter-import/fingerprint'
import { importedGrammarTopics } from '../worter-import/grammar-topics'

interface TestUser {
  accountStatus: AccountStatus
  collection: 'users'
  id: number
  role: UserRole
}

function createUser(
  role: UserRole,
  accountStatus: AccountStatus = 'active',
): TestUser {
  return { accountStatus, collection: 'users', id: 7, role }
}

function createAccessArgs(user: unknown): AccessArgs {
  return { req: { user } as PayloadRequest }
}

function namedField(name: string) {
  function find(fields: Field[]): Field | undefined {
    for (const field of fields) {
      if ('name' in field && field.name === name) return field

      if (field.type === 'tabs') {
        const nested = find(field.tabs.flatMap((tab) => tab.fields))
        if (nested) return nested
      }

      if (
        field.type === 'array' ||
        field.type === 'collapsible' ||
        field.type === 'group' ||
        field.type === 'row'
      ) {
        const nested = find(field.fields)
        if (nested) return nested
      }
    }

    return undefined
  }

  const field = find(GrammarTopics.fields)

  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

function groupField(groupName: string, fieldName: string) {
  const group = namedField(groupName)
  if (group.type !== 'group') throw new Error(`${groupName} must be a group`)

  const field = group.fields.find(
    (candidate) => 'name' in candidate && candidate.name === fieldName,
  )
  if (!field) throw new Error(`Missing ${groupName}.${fieldName}`)
  return field
}

function operationArgs(
  draft: boolean,
  operation: 'create' | 'restoreVersion' | 'update',
  role: UserRole = 'admin',
  overrideAccess = false,
) {
  return {
    args: { draft },
    collection: GrammarTopics,
    context: {},
    operation,
    overrideAccess,
    req: {
      context: {},
      t: vi.fn(),
      user: createUser(role),
    } as unknown as PayloadRequest,
  } as unknown as Parameters<CollectionBeforeOperationHook>[0]
}

function changeArgs(
  data: Record<string, unknown>,
  originalDoc: Record<string, unknown> | undefined,
  context: Record<string, unknown>,
) {
  return {
    collection: GrammarTopics,
    context,
    data,
    operation: originalDoc ? 'update' : 'create',
    originalDoc,
    req: { context } as PayloadRequest,
  } as unknown as Parameters<CollectionBeforeValidateHook>[0]
}

const validPublication = {
  cefrLevel: 'A2',
  english: { explanations: [{ explanation: richTextParagraphs('Use haben for most verbs.') }] },
  englishTitle: 'Perfekt with haben',
  name: 'Perfekt mit haben und sein',
  summary: 'The Perfekt is haben or sein plus the past participle.',
}

async function fieldAccess(
  field: Field,
  operation: 'create' | 'read' | 'update',
  user: unknown,
): Promise<unknown> {
  if (!('access' in field)) throw new Error('Field has no access')
  const access = (field.access as Record<string, ((args: unknown) => unknown) | undefined> | undefined)?.[operation]
  return access?.({ req: { user } as PayloadRequest })
}

describe('grammar topics collection schema', () => {
  test('enables drafts and useful admin defaults', () => {
    expect(GrammarTopics.slug).toBe('grammar-topics')
    expect(GrammarTopics.versions).toEqual({
      drafts: { autosave: false, validate: false },
      maxPerDoc: 50,
    })
    expect(GrammarTopics.admin).toMatchObject({
      defaultColumns: ['order', 'englishTitle', 'name', 'cefrLevel', 'category', 'review.banglaStatus', 'lifecycleStatus', '_status'],
      useAsTitle: 'englishTitle',
    })
    expect(GrammarTopics.defaultSort).toBe('order')
  })

  test('organizes editing into stable workflow sections', () => {
    const tabs = GrammarTopics.fields.find((field) => field.type === 'tabs')

    if (!tabs || tabs.type !== 'tabs') throw new Error('Missing workflow tabs')

    expect(tabs.tabs.map((tab) => tab.label)).toEqual([
      'German identity',
      'English support',
      'Bangla support',
      'Examples',
      'Relationships',
    ])
  })

  test("holds Wörter's identity fields: English and German title, learning order, category, summary and rule", () => {
    expect(namedField('name')).toMatchObject({ type: 'text', index: true, label: 'German title', required: true })
    expect(namedField('englishTitle')).toMatchObject({ type: 'text', label: 'English title', required: true })
    expect(namedField('cefrLevel')).toMatchObject({ type: 'select', index: true, required: true })
    expect(namedField('order')).toMatchObject({ type: 'number', index: true, label: 'Learning order' })
    expect(namedField('category')).toMatchObject({ type: 'text', index: true })
    expect(namedField('summary')).toMatchObject({ type: 'textarea', required: true })
    expect(namedField('rule')).toMatchObject({ type: 'text' })
    expect(() => namedField('shortRule')).toThrow('Missing field: shortRule')
  })

  test('holds explanations as rich text with tables, and keeps Bangla optional', () => {
    const explanations = groupField('english', 'explanations')
    if (explanations.type !== 'array') throw new Error('english.explanations must be an array')
    expect(explanations.fields[0]).toMatchObject({ name: 'explanation', type: 'richText', required: true })
    expect(() => groupField('english', 'explanation')).toThrow('Missing english.explanation')

    const bangla = groupField('bangla', 'explanation')
    expect(bangla).toMatchObject({ type: 'richText' })
    expect('required' in bangla ? bangla.required : undefined).toBeUndefined()
  })

  test('links prerequisites to other grammar topics, never to the topic itself', () => {
    const prerequisites = namedField('prerequisites')
    expect(prerequisites).toMatchObject({
      type: 'relationship',
      hasMany: true,
      relationTo: 'grammar-topics',
    })
    if (prerequisites.type !== 'relationship' || typeof prerequisites.filterOptions !== 'function') {
      throw new Error('prerequisites need filter options')
    }
    expect(prerequisites.filterOptions({ id: 14 } as never)).toEqual({ id: { not_equals: 14 } })
    expect(prerequisites.filterOptions({ id: undefined } as never)).toBe(true)
  })

  test('keeps outside links as a title and a URL', () => {
    const links = namedField('links')
    if (links.type !== 'array') throw new Error('links must be an array')
    expect(links.fields).toMatchObject([
      { name: 'title', type: 'text', required: true },
      { name: 'url', type: 'text', required: true },
    ])
  })

  test('shows the first batch, the share of sentences and the import key read-only: only the Wörter import writes them', async () => {
    for (const name of ['firstBatch', 'sentenceShare', 'importKey']) {
      const field = namedField(name)
      if (!('admin' in field)) throw new Error(`Unexpected field shape: ${name}`)
      expect((field.admin as { readOnly?: boolean } | undefined)?.readOnly).toBe(true)
      for (const role of ['admin', 'editor'] as const) {
        expect(await fieldAccess(field, 'create', createUser(role))).toBe(false)
        expect(await fieldAccess(field, 'update', createUser(role))).toBe(false)
      }
    }
    expect(namedField('firstBatch')).toMatchObject({ type: 'number', label: 'First batch' })
    expect(namedField('sentenceShare')).toMatchObject({ type: 'number', label: 'Share of sentences (%)' })
    expect(namedField('importKey')).toMatchObject({ type: 'text', index: true, unique: true })
  })

  test("keeps the Wörter import's bookkeeping read-only and hidden from the public", async () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      const field = namedField(name)
      expect(await fieldAccess(field, 'update', createUser('admin'))).toBe(false)
      expect(await fieldAccess(field, 'read', createUser('editor'))).toBe(true)
      expect(await fieldAccess(field, 'read', null)).toBe(false)
    }
  })

  test('archives instead of deleting, with the lifecycle reserved for admins', async () => {
    const lifecycle = namedField('lifecycleStatus')
    expect(lifecycle).toMatchObject({
      type: 'select',
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Archived', value: 'archived' },
      ],
      required: true,
    })
    expect(await fieldAccess(lifecycle, 'update', createUser('admin'))).toBe(true)
    expect(await fieldAccess(lifecycle, 'update', createUser('editor'))).toBe(false)
  })

  test('keeps examples aligned with a required English explanation', () => {
    const examples = namedField('examples')
    if (examples.type !== 'array') throw new Error('examples must be an array')

    expect(examples.fields).toMatchObject([
      { name: 'germanSentence', required: true },
      { name: 'englishExplanation', required: true },
      { name: 'banglaExplanation' },
    ])
    expect(
      'required' in examples.fields[2] ? examples.fields[2].required : undefined,
    ).toBeUndefined()
  })

  test('bounds relationships to topics and words', () => {
    const topicTags = namedField('topicTags')
    const relatedWords = namedField('relatedWords')

    expect(topicTags).toMatchObject({
      type: 'relationship',
      hasMany: true,
      maxDepth: 1,
      relationTo: 'topic-tags',
    })
    expect(relatedWords).toMatchObject({
      type: 'relationship',
      hasMany: true,
      maxDepth: 0,
      relationTo: 'words',
    })
  })

  test('tracks only review targets that have real content', () => {
    const review = namedField('review')
    if (review.type !== 'group') throw new Error('review must be a group')

    expect(
      review.fields.map((field) => ('name' in field ? field.name : null)),
    ).toEqual(['germanReviewed', 'englishReviewed', 'banglaReviewed', 'banglaStillFits', 'banglaStatus', 'banglaReviewedBy', 'banglaReviewedAt', 'banglaSourceFingerprint'])
  })
})

describe('grammar topics access', () => {
  test('allows only active editorial users to write', async () => {
    const create = GrammarTopics.access?.create
    const update = GrammarTopics.access?.update
    const deleteAccess = GrammarTopics.access?.delete

    if (!create || !update || !deleteAccess) {
      throw new Error('Missing grammar topic write access')
    }

    expect(await create(createAccessArgs(createUser('admin')))).toBe(true)
    expect(await create(createAccessArgs(createUser('editor')))).toBe(true)
    expect(await create(createAccessArgs(createUser('learner')))).toBe(false)
    expect(await create(createAccessArgs(null))).toBe(false)
    expect(
      await update(createAccessArgs(createUser('editor', 'suspended'))),
    ).toBe(false)
    expect(await deleteAccess(createAccessArgs(createUser('admin')))).toBe(true)
    expect(await deleteAccess(createAccessArgs(createUser('editor')))).toBe(
      false,
    )
  })

  test('shows drafts and archived topics only to active editorial users', async () => {
    const read = GrammarTopics.access?.read
    const readVersions = GrammarTopics.access?.readVersions
    const published = {
      and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
    }

    if (!read || !readVersions) throw new Error('Missing read access')

    expect(await read(createAccessArgs(createUser('admin')))).toBe(true)
    expect(await read(createAccessArgs(createUser('editor')))).toBe(true)
    expect(await read(createAccessArgs(createUser('learner')))).toEqual(
      published,
    )
    expect(await read(createAccessArgs(null))).toEqual(published)
    expect(await readVersions(createAccessArgs(createUser('learner')))).toBe(
      false,
    )
  })

  test('hides unreviewed Bangla from the group and from examples', async () => {
    const bangla = namedField('bangla')
    if (bangla.type !== 'group') throw new Error('bangla must be a group')

    const examples = namedField('examples')
    if (examples.type !== 'array') throw new Error('examples must be an array')

    const groupRead = bangla.access?.read
    const exampleRead =
      'access' in examples.fields[2]
        ? examples.fields[2].access?.read
        : undefined

    if (!groupRead || !exampleRead) throw new Error('Missing Bangla gating')

    const pending = {
      doc: { review: { banglaReviewed: false } },
      req: { user: null } as PayloadRequest,
    }
    const approved = {
      doc: { review: { banglaReviewed: true } },
      req: { user: null } as PayloadRequest,
    }

    expect(await groupRead(pending as never)).toBe(false)
    expect(await exampleRead(pending as never)).toBe(false)
    expect(await groupRead(approved as never)).toBe(true)
    expect(await exampleRead(approved as never)).toBe(true)
  })

  test('allows editors to save drafts but rejects publish and restore attempts', () => {
    expect(() =>
      enforceEditorDrafts(operationArgs(true, 'create', 'editor')),
    ).not.toThrow()
    expect(() =>
      enforceEditorDrafts(operationArgs(false, 'create', 'editor')),
    ).toThrow(Forbidden)
    expect(() =>
      enforceEditorDrafts(operationArgs(false, 'update', 'editor')),
    ).toThrow(Forbidden)
    expect(() =>
      enforceEditorDrafts(operationArgs(false, 'restoreVersion', 'editor')),
    ).toThrow(Forbidden)
    expect(() =>
      enforceEditorDrafts(operationArgs(false, 'update', 'admin')),
    ).not.toThrow()
    expect(() =>
      enforceEditorDrafts(operationArgs(false, 'update', 'editor', true)),
    ).not.toThrow()
  })
})

describe('grammar topic publication validation', () => {
  test('reports each publication blocker with a stable field path', () => {
    expect(validateGrammarTopicForPublication({})).toEqual([
      {
        message:
          'Enter the German grammar topic name in German identity before publishing.',
        path: 'name',
      },
      {
        message: 'Choose a CEFR level in German identity before publishing.',
        path: 'cefrLevel',
      },
      {
        message: 'Enter the English title in German identity before publishing.',
        path: 'englishTitle',
      },
      {
        message: 'Summarise the topic in German identity before publishing.',
        path: 'summary',
      },
      {
        message:
          'Write a non-empty explanation in English support before publishing.',
        path: 'english.explanations',
      },
    ])
  })

  test('accepts a complete topic and rejects whitespace-only German text', () => {
    expect(validateGrammarTopicForPublication(validPublication)).toEqual([])
    expect(
      validateGrammarTopicForPublication({
        ...validPublication,
        summary: '   ',
      }).map((error) => error.path),
    ).toEqual(['summary'])
  })

  test('rejects a structurally valid but empty English explanation', () => {
    expect(
      validateGrammarTopicForPublication({
        ...validPublication,
        english: { explanations: [{ explanation: richTextParagraphs('   ') }] },
      }).map((error) => error.path),
    ).toEqual(['english.explanations'])
  })

  test('keeps stored values when an update omits them', () => {
    expect(
      mergeGrammarTopicPublicationInput({ name: 'Relativsätze' }, validPublication),
    ).toMatchObject({
      cefrLevel: 'A2',
      englishTitle: validPublication.englishTitle,
      name: 'Relativsätze',
      summary: validPublication.summary,
    })
    expect(
      mergeGrammarTopicPublicationInput({ english: {} }, validPublication)
        .english?.explanations,
    ).toEqual(validPublication.english.explanations)
    expect(
      mergeGrammarTopicPublicationInput({ english: null }, validPublication)
        .english?.explanations,
    ).toBeUndefined()
  })

  test('validates publishes and skips drafts', () => {
    const publishContext = { validateGrammarTopicPublication: true }
    const draftContext = { validateGrammarTopicPublication: false }

    expect(() =>
      enforceGrammarTopicPublication(changeArgs({}, undefined, draftContext)),
    ).not.toThrow()
    expect(() =>
      enforceGrammarTopicPublication(changeArgs({}, undefined, publishContext)),
    ).toThrow(ValidationError)
    expect(() =>
      enforceGrammarTopicPublication(
        changeArgs(validPublication, undefined, publishContext),
      ),
    ).not.toThrow()
  })

  test('marks publish intent for writes but not for drafts', () => {
    const publish = operationArgs(false, 'update')
    const draft = operationArgs(true, 'update')

    markGrammarTopicPublicationIntent(publish as never)
    markGrammarTopicPublicationIntent(draft as never)

    expect(publish.req.context.validateGrammarTopicPublication).toBe(true)
    expect(draft.req.context.validateGrammarTopicPublication).toBe(false)
  })
})

describe('grammar topic edited flag', () => {
  type BeforeChange = NonNullable<NonNullable<typeof GrammarTopics.hooks>['beforeChange']>[number]

  const imported = {
    category: 'Cases',
    cefrLevel: 'A1',
    english: { explanations: [{ explanation: richTextParagraphs('Ask wen oder was?'), id: 'row-1' }] },
    englishTitle: 'The accusative case',
    firstBatch: 1,
    importKey: 'accusative',
    links: [{ id: 'row-2', title: 'Der Akkusativ', url: 'https://example.org/accusative' }],
    name: 'Der Akkusativ',
    order: 14,
    prerequisites: [3, 5],
    rule: 'accusative_object',
    sentenceShare: 47.78,
    summary: 'The accusative marks the direct object.',
  }
  const fingerprint = importFingerprint(importedGrammarTopics(new Map()).importedValues(imported))

  async function editedAfterSave(data: Record<string, unknown>): Promise<unknown> {
    let result = data
    for (const hook of (GrammarTopics.hooks?.beforeChange ?? []) as BeforeChange[]) {
      result = await hook({
        collection: GrammarTopics,
        context: {},
        data: result,
        operation: 'update',
        originalDoc: { ...imported, id: 14, importFingerprint: fingerprint },
        req: { context: {} } as PayloadRequest,
      } as unknown as Parameters<BeforeChange>[0])
    }
    return result.edited
  }

  test('is off while the imported fields still hash to the stored fingerprint (Bangla is not imported)', async () => {
    expect(
      await editedAfterSave({
        ...imported,
        _status: 'published',
        bangla: { explanation: richTextParagraphs('কর্ম কারক') },
        importFingerprint: fingerprint,
        prerequisites: [{ id: 3 }, { id: 5 }],
      }),
    ).toBe(false)
  })

  test('is on once an explanation or a prerequisite differs', async () => {
    const otherExplanation = { explanations: [{ explanation: richTextParagraphs('An editor wrote this.') }] }
    expect(await editedAfterSave({ ...imported, _status: 'published', english: otherExplanation, importFingerprint: fingerprint })).toBe(true)
    expect(await editedAfterSave({ ...imported, _status: 'published', importFingerprint: fingerprint, prerequisites: [3] })).toBe(true)
  })
})
