import type {
  AccessArgs,
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  Field,
  PayloadRequest,
} from 'payload'
import { Forbidden, ValidationError } from 'payload'
import { describe, expect, test, vi } from 'vitest'

import {
  canManageWordLifecycle,
  Words,
  wordLifecycleStatuses,
  wordTypes,
  wordUsageLabels,
} from '../../../collections/Words'
import { enforceEditorDrafts } from '../../../collections/hooks/content'
import {
  enforceWordPublication,
  markWordPublicationIntent,
  mergeWordPublicationInput,
  validateWordForPublication,
} from '../../../collections/hooks/words'
import { importFingerprint } from '../worter-import/fingerprint'
import { importedWords } from '../worter-import/words'
import type { AccountStatus, UserRole } from './access'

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
  return {
    accountStatus,
    collection: 'users',
    id: 7,
    role,
  }
}

function createAccessArgs(user: unknown): AccessArgs {
  return {
    req: { user } as PayloadRequest,
  }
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

  const field = find(Words.fields)

  if (!field) throw new Error(`Missing field: ${name}`)
  return field
}

function operationArgs(
  draft: boolean,
  operation: 'create' | 'restoreVersion' | 'update',
  role: UserRole = 'admin',
) {
  return {
    args: { draft },
    collection: Words,
    context: {},
    operation,
    overrideAccess: false,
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
    collection: Words,
    context,
    data,
    operation: originalDoc ? 'update' : 'create',
    originalDoc,
    req: {
      context,
    } as PayloadRequest,
  } as unknown as Parameters<CollectionBeforeValidateHook>[0]
}

const validPublication = {
  cefrLevel: 'A1',
  english: {
    meanings: [{ meaning: 'appointment' }],
  },
  headword: 'der Termin',
  lemma: 'Termin',
  wordType: 'noun',
}

describe('words collection schema', () => {
  test('organizes editing into stable workflow sections', () => {
    const tabs = Words.fields.find((field) => field.type === 'tabs')
    const publishing = Words.fields.find(
      (field) => field.type === 'collapsible',
    )

    if (!tabs || tabs.type !== 'tabs') throw new Error('Missing workflow tabs')
    if (!publishing || publishing.type !== 'collapsible') {
      throw new Error('Missing publishing sidebar')
    }

    expect(tabs.tabs.map((tab) => tab.label)).toEqual([
      'German identity',
      'Meanings',
      'English support',
      'Bangla support',
      'Frequency and coverage',
      'Word relations',
      'Main phrase',
      'Relationships',
    ])
    expect(tabs.tabs.every((tab) => !('name' in tab))).toBe(true)
    expect(publishing).toMatchObject({
      admin: { initCollapsed: false, position: 'sidebar' },
      label: 'Review and publishing',
    })
    expect(namedField('duplicateWordWarning')).toMatchObject({
      type: 'ui',
      admin: {
        components: {
          Field:
            '/src/components/admin/words/duplicate-word-warning#DuplicateWordWarning',
        },
      },
    })
    expect(namedField('localizedPreviewLinks')).toMatchObject({
      type: 'ui',
      admin: {
        components: {
          Field:
            '/src/components/admin/words/localized-preview-links#LocalizedPreviewLinks',
        },
      },
    })
  })

  test('enables drafts and useful admin defaults', () => {
    expect(Words.slug).toBe('words')
    expect(Words.versions).toEqual({
      drafts: { autosave: false, validate: false },
      maxPerDoc: 50,
    })
    expect(Words.admin).toMatchObject({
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
    })
    // 15,000 imported words: the list opens in rank order.
    expect(Words.defaultSort).toBe('rank')
  })

  test('keeps the headword learners see apart from the bare lemma', () => {
    const headword = namedField('headword')
    const lemma = namedField('lemma')
    const slug = namedField('slug')

    expect(headword).toMatchObject({
      index: true,
      label: 'Headword',
      required: true,
      type: 'text',
    })
    expect(lemma).toMatchObject({
      index: true,
      label: 'Lemma',
      required: true,
      type: 'text',
    })
    expect(slug.type).toBe('text')
  })

  test('generates the public slug from the headword, not the lemma', async () => {
    const generateSlug = namedField('generateSlug')
    const hook =
      generateSlug.type === 'checkbox' ? generateSlug.hooks?.beforeChange?.[0] : undefined
    if (!hook) throw new Error('Missing slug generation hook')

    const data: Record<string, unknown> = {
      headword: 'der Termin',
      lemma: 'Termin',
    }
    await hook({
      collection: Words,
      data,
      operation: 'create',
      req: {},
      value: true,
    } as never)

    expect(data.slug).toBe('der-termin')
  })

  test('holds several usage labels from Wörter\'s set instead of one register', () => {
    expect(wordUsageLabels).toEqual([
      'vulgar',
      'offensive',
      'derogatory',
      'impolite',
      'slang',
      'colloquial',
      'euphemistic',
      'humorous',
      'formal',
      'literary',
      'outdated',
      'archaic',
      'historical',
      'rare',
      'figurative',
      'austrian',
      'swiss',
      'regional',
      'regional-gdr',
    ])

    const usageLabels = namedField('usageLabels')
    if (usageLabels.type !== 'select') throw new Error('Usage labels must be a select')

    expect(usageLabels).toMatchObject({ hasMany: true, label: 'Usage labels' })
    expect('required' in usageLabels && usageLabels.required).toBeFalsy()
    expect(usageLabels.options).toEqual(
      expect.arrayContaining([
        { label: 'Vulgar', value: 'vulgar' },
        { label: 'Austrian', value: 'austrian' },
        { label: 'Regional (GDR)', value: 'regional-gdr' },
      ]),
    )
    expect(usageLabels.options).toHaveLength(19)
    expect(() => namedField('register')).toThrow('Missing field: register')
  })

  test('defines the canonical word type and lifecycle options', () => {
    expect(wordTypes).toEqual([
      'noun',
      'verb',
      'adjective',
      'adverb',
      'preposition',
      'conjunction',
      'interjection',
      'pronoun',
      'numeral',
      'article-determiner',
      'preposition-contraction',
      'particle',
    ])
    expect(wordLifecycleStatuses).toEqual(['active', 'archived'])

    const lemma = namedField('lemma')
    const wordType = namedField('wordType')
    const lifecycle = namedField('lifecycleStatus')

    expect(lemma).toMatchObject({ index: true, required: true, type: 'text' })
    expect(wordType).toMatchObject({ required: true, type: 'select' })
    expect(wordType).toMatchObject({ index: true, label: 'Word type' })
    if (wordType.type !== 'select') throw new Error('Word type must be a select')
    expect(wordType.options).toEqual(
      expect.arrayContaining([
        { label: 'Article / determiner', value: 'article-determiner' },
        { label: 'Preposition (contraction)', value: 'preposition-contraction' },
      ]),
    )
    expect(lifecycle).toMatchObject({
      defaultValue: 'active',
      index: true,
      label: 'Public lifecycle',
      required: true,
      type: 'select',
    })
    expect(lifecycle).toMatchObject({
      admin: { description: expect.stringContaining('Archive instead of deleting') },
    })
  })

  test('has no usefulness score; rank and batch replace it', () => {
    expect(() => namedField('usefulnessScore')).toThrow(
      'Missing field: usefulnessScore',
    )
  })

  test('shows rank, batch and the import key read-only: only the Wörter import writes them', async () => {
    for (const name of ['rank', 'batch', 'importKey']) {
      const field = namedField(name)
      if (!('admin' in field) || !('access' in field)) {
        throw new Error(`Unexpected field shape: ${name}`)
      }

      expect(field.admin?.readOnly).toBe(true)
      expect(field).toMatchObject({ index: true })
      for (const role of ['admin', 'editor'] as const) {
        const args = {
          req: { user: createUser(role) } as PayloadRequest,
        } as Parameters<NonNullable<NonNullable<typeof field.access>['update']>>[0]
        expect(await field.access?.create?.(args)).toBe(false)
        expect(await field.access?.update?.(args)).toBe(false)
      }
    }

    expect(namedField('rank')).toMatchObject({ label: 'Rank', type: 'number' })
    expect(namedField('batch')).toMatchObject({ label: 'Batch', type: 'number' })
    expect(namedField('importKey')).toMatchObject({ type: 'text', unique: true })
  })

  test("keeps the Wörter import's bookkeeping read-only, with edited and open conflict as list filters", async () => {
    for (const name of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
      const field = namedField(name)
      if (!('admin' in field) || !('access' in field)) {
        throw new Error(`Unexpected field shape: ${name}`)
      }

      expect(field.admin?.readOnly).toBe(true)
      for (const role of ['admin', 'editor'] as const) {
        const args = {
          req: { user: createUser(role) } as PayloadRequest,
        } as Parameters<NonNullable<NonNullable<typeof field.access>['update']>>[0]
        expect(await field.access?.create?.(args)).toBe(false)
        expect(await field.access?.update?.(args)).toBe(false)
        expect(await field.access?.read?.(args)).toBe(true)
      }
      for (const user of [createUser('learner'), null]) {
        const args = { req: { user } as PayloadRequest } as Parameters<
          NonNullable<NonNullable<typeof field.access>['read']>
        >[0]
        expect(await field.access?.read?.(args)).toBe(false)
      }
    }

    expect(namedField('importFingerprint')).toMatchObject({ type: 'text' })
    expect(namedField('edited')).toMatchObject({ index: true, label: 'Edited', type: 'checkbox' })
    expect(namedField('openImportConflict')).toMatchObject({
      index: true,
      label: 'Open import conflict',
      type: 'checkbox',
    })
    expect(namedField('archivedByImport')).toMatchObject({ type: 'checkbox' })
  })

  test('flags an estimated CEFR level', () => {
    expect(namedField('cefrEstimated')).toMatchObject({
      defaultValue: false,
      label: 'Estimated CEFR level',
      type: 'checkbox',
    })
  })

  test('models noun-only fields and public relationships', async () => {
    const gender = namedField('gender')
    const pluralForm = namedField('pluralForm')
    const topicTags = namedField('topicTags')
    const relatedWords = namedField('relatedWords')

    if (gender.type !== 'select' || pluralForm.type !== 'text') {
      throw new Error('Unexpected noun field type')
    }
    if (topicTags.type !== 'relationship') {
      throw new Error('Topic tags must be a relationship')
    }
    if (relatedWords.type !== 'relationship') {
      throw new Error('Related words must be a relationship')
    }

    expect(
      gender.admin?.condition?.(
        { wordType: 'noun' },
        {} as never,
        {} as never,
      ),
    ).toBe(true)
    expect(
      pluralForm.admin?.condition?.(
        { wordType: 'verb' },
        {} as never,
        {} as never,
      ),
    ).toBe(false)
    expect(topicTags).toMatchObject({
      hasMany: true,
      maxDepth: 1,
      relationTo: 'topic-tags',
    })
    expect(relatedWords).toMatchObject({
      hasMany: true,
      maxDepth: 0,
      relationTo: 'words',
    })
  })

  test('keeps English meanings and Bangla optional at field level', () => {
    const english = namedField('english')
    const bangla = namedField('bangla')
    const review = namedField('review')

    if (english.type !== 'group' || bangla.type !== 'group') {
      throw new Error('Learner support must use groups')
    }
    if (review.type !== 'group') {
      throw new Error('Unexpected review type')
    }

    const englishMeanings = english.fields.find(
      (field) => 'name' in field && field.name === 'meanings',
    )
    const banglaMeanings = bangla.fields.find(
      (field) => 'name' in field && field.name === 'meanings',
    )
    // Publishing still needs a meaning (the publication hook); the field
    // itself is optional so an imported word without English terms can be
    // published (ADR 0005).
    expect(englishMeanings).toMatchObject({ type: 'array' })
    expect(englishMeanings).not.toHaveProperty('required', true)
    expect(englishMeanings).not.toHaveProperty('minRows')
    expect(banglaMeanings).toMatchObject({ type: 'array' })
    expect(
      banglaMeanings && 'required' in banglaMeanings
        ? banglaMeanings.required
        : undefined,
    ).toBeUndefined()
    expect(bangla.access?.read).toBeTypeOf('function')
    expect(
      review.fields.map((field) => ('name' in field ? field.name : null)),
    ).toEqual([
      'germanReviewed',
      'englishReviewed',
      'banglaReviewed',
      'audioReviewed',
      'quizReviewed',
      'banglaStillFits',
      'banglaStatus',
      'banglaReviewedBy',
      'banglaReviewedAt',
      'banglaSourceFingerprint',
    ])
  })
})

describe('words access and workflow', () => {
  test('allows editorial writes while reserving deletion for admins', async () => {
    const create = Words.access?.create
    const update = Words.access?.update
    const deleteAccess = Words.access?.delete

    if (!create || !update || !deleteAccess) {
      throw new Error('Missing word write access')
    }

    for (const access of [create, update]) {
      expect(await access(createAccessArgs(createUser('admin')))).toBe(true)
      expect(await access(createAccessArgs(createUser('editor')))).toBe(true)
      expect(await access(createAccessArgs(createUser('learner')))).toBe(false)
      expect(await access(createAccessArgs(null))).toBe(false)
    }

    expect(await deleteAccess(createAccessArgs(createUser('admin')))).toBe(true)
    expect(await deleteAccess(createAccessArgs(createUser('editor')))).toBe(
      false,
    )
  })

  test('limits non-editorial reads to active published words', async () => {
    const read = Words.access?.read
    if (!read) throw new Error('Missing word read access')

    const publicConstraint = {
      and: [
        { _status: { equals: 'published' } },
        { lifecycleStatus: { equals: 'active' } },
      ],
    }

    expect(await read(createAccessArgs(createUser('admin')))).toBe(true)
    expect(await read(createAccessArgs(createUser('editor')))).toBe(true)
    expect(await read(createAccessArgs(createUser('learner')))).toEqual(
      publicConstraint,
    )
    expect(await read(createAccessArgs(null))).toEqual(publicConstraint)
    expect(
      await read(
        createAccessArgs(
          createUser('admin', 'suspended'),
        ),
      ),
    ).toEqual(publicConstraint)
  })

  test('reserves lifecycle changes for active admins', async () => {
    expect(
      await canManageWordLifecycle(
        createAccessArgs(createUser('admin')) as never,
      ),
    ).toBe(true)
    expect(
      await canManageWordLifecycle(
        createAccessArgs(createUser('editor')) as never,
      ),
    ).toBe(false)
    expect(
      await canManageWordLifecycle(
        createAccessArgs(createUser('admin', 'suspended')) as never,
      ),
    ).toBe(false)
  })

  test('hides pending Bangla support', async () => {
    const bangla = namedField('bangla')

    if (bangla.type !== 'group') {
      throw new Error('Unexpected learner content fields')
    }

    const groupRead = bangla.access?.read

    if (!groupRead) {
      throw new Error('Missing Bangla read access')
    }

    const pending = {
      doc: { review: { banglaReviewed: false } },
      req: { user: null } as PayloadRequest,
    }
    const approved = {
      doc: { review: { banglaReviewed: true } },
      req: { user: null } as PayloadRequest,
    }

    expect(await groupRead(pending as never)).toBe(false)
    expect(await groupRead(approved as never)).toBe(true)
  })

  test('has no embedded examples: they live in the Examples collection', () => {
    expect(() => namedField('examples')).toThrow()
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
  })
})

describe('word publication validation', () => {
  test('reports each publication blocker with a stable field path', () => {
    expect(validateWordForPublication({})).toEqual([
      {
        message:
          'Enter the German headword in German identity before publishing.',
        path: 'headword',
      },
      {
        message:
          'Enter the bare German lemma in German identity before publishing.',
        path: 'lemma',
      },
      {
        message: 'Choose a word type in German identity before publishing.',
        path: 'wordType',
      },
      {
        message: 'Choose a CEFR level in German identity before publishing.',
        path: 'cefrLevel',
      },
      {
        message:
          'Add at least one non-empty meaning in English support before publishing.',
        path: 'english.meanings',
      },
    ])
  })

  test.each([
    ['headword', { ...validPublication, headword: ' ' }],
    ['lemma', { ...validPublication, lemma: ' ' }],
    ['wordType', { ...validPublication, wordType: undefined }],
    ['cefrLevel', { ...validPublication, cefrLevel: undefined }],
    [
      'english.meanings',
      { ...validPublication, english: { meanings: [] } },
    ],
  ])('isolates the %s publish blocker', (path, input) => {
    expect(validateWordForPublication(input)).toEqual([
      expect.objectContaining({ path }),
    ])
  })

  test('rejects whitespace-only meanings and accepts a valid word', () => {
    expect(
      validateWordForPublication({
        ...validPublication,
        english: { meanings: [{ meaning: '   ' }] },
      }),
    ).toEqual([expect.objectContaining({ path: 'english.meanings' })])
    expect(validateWordForPublication(validPublication)).toEqual([])
  })

  test('merges partial updates without discarding stored meanings', () => {
    expect(
      mergeWordPublicationInput(
        { headword: 'der neue Termin' },
        validPublication,
      ),
    ).toEqual({
      ...validPublication,
      headword: 'der neue Termin',
    })

    expect(
      mergeWordPublicationInput(
        { english: { meanings: [] } },
        validPublication,
      ).english?.meanings,
    ).toEqual([])
  })

  test('allows incomplete drafts but validates published creates and updates', () => {
    const draftOperation = operationArgs(true, 'create')
    markWordPublicationIntent(draftOperation)
    expect(() =>
      enforceWordPublication(
        changeArgs({}, undefined, draftOperation.req.context),
      ),
    ).not.toThrow()

    const publishOperation = operationArgs(false, 'create')
    markWordPublicationIntent(publishOperation)
    expect(() =>
      enforceWordPublication(
        changeArgs({}, undefined, publishOperation.req.context),
      ),
    ).toThrow(ValidationError)
    expect(() =>
      enforceWordPublication(
        changeArgs(validPublication, undefined, publishOperation.req.context),
      ),
    ).not.toThrow()
  })

  test('does not apply the publication check to a Wörter import, whose content counts as reviewed', () => {
    const importOperation = operationArgs(false, 'create')
    importOperation.req.context.worterImport = true
    markWordPublicationIntent(importOperation)

    expect(() =>
      enforceWordPublication(
        changeArgs(
          { ...validPublication, english: { meanings: [] } },
          undefined,
          importOperation.req.context,
        ),
      ),
    ).not.toThrow()
  })

  test('applies the same publication intent to restored versions', () => {
    const draftRestore = operationArgs(true, 'restoreVersion')
    markWordPublicationIntent(draftRestore)
    expect(draftRestore.req.context.validateWordPublication).toBe(false)

    const publishedRestore = operationArgs(false, 'restoreVersion')
    markWordPublicationIntent(publishedRestore)
    expect(publishedRestore.req.context.validateWordPublication).toBe(true)
  })
})

describe('edited flag', () => {
  type BeforeChange = NonNullable<NonNullable<typeof Words.hooks>['beforeChange']>[number]

  const imported = {
    batch: 1,
    cefrEstimated: false,
    cefrLevel: 'A1',
    english: { meanings: [{ id: 'row-1', meaning: 'man' }] },
    gender: 'der',
    headword: 'der Mann',
    importKey: 'Mann|noun',
    lemma: 'Mann',
    rank: 81,
    usageLabels: [],
    wordType: 'noun',
  }
  const fingerprint = importFingerprint(importedWords.importedValues(imported))

  async function editedAfterSave(
    data: Record<string, unknown>,
    req: Partial<PayloadRequest> = { context: {} },
    stored: Record<string, unknown> = { ...imported, id: 1, importFingerprint: fingerprint },
  ): Promise<unknown> {
    const hooks = Words.hooks?.beforeChange ?? []
    let result = data
    for (const hook of hooks as BeforeChange[]) {
      result = await hook({
        collection: Words,
        context: req.context ?? {},
        data: result,
        operation: 'update',
        originalDoc: stored,
        req: req as PayloadRequest,
      } as unknown as Parameters<BeforeChange>[0])
    }
    return result.edited
  }

  test('is off while the imported fields still hash to the stored fingerprint', async () => {
    const saved = { ...imported, bangla: { meanings: [{ meaning: 'পুরুষ' }] }, importFingerprint: fingerprint }

    expect(await editedAfterSave({ ...saved, _status: 'published' })).toBe(false)
  })

  test('is on once an imported field differs, and off again when it is changed back', async () => {
    const changed = { ...imported, headword: 'der Mann!', importFingerprint: fingerprint }

    expect(await editedAfterSave({ ...changed, _status: 'published' })).toBe(true)
    expect(await editedAfterSave({ ...imported, _status: 'published', importFingerprint: fingerprint })).toBe(false)
  })

  test('is on for an unpublished draft, which the import must not publish', async () => {
    expect(await editedAfterSave({ ...imported, _status: 'draft', importFingerprint: fingerprint })).toBe(true)
  })

  // Payload's restoreVersion runs the hooks on the old version's data (a
  // published version) and only then sets `_status: 'draft'`; the admin's
  // "restore as draft" asks for it with `?draft=true`.
  test('is on for a version restored as a draft, which the import must not publish', async () => {
    const restoredVersion = { ...imported, _status: 'published', importFingerprint: fingerprint }
    const restoring = (draft: unknown) =>
      ({ context: { isRestoringVersion: true }, query: { draft } }) as unknown as Partial<PayloadRequest>

    expect(await editedAfterSave(restoredVersion, restoring('true'))).toBe(true)
    expect(await editedAfterSave(restoredVersion, restoring('false'))).toBe(false)
  })

  // Payload's restoreVersion strips the fields the user may not write from
  // the old version's data (field access), and a draft restore saves only a
  // version: the import key, the fingerprint and the measured figures were
  // lost, so the next import no longer found the word.
  test('a restore keeps the fields the user may not write as the word has them now', async () => {
    const hooks = Words.hooks?.beforeChange ?? []
    const current = {
      ...imported,
      _status: 'published',
      id: 1,
      importFingerprint: fingerprint,
      importFingerprintFields: ['headword'],
      importKey: 'Mann|noun',
      measures: { frequency: 120, perMillion: 3 },
      openImportConflict: true,
    }
    // The old version as Payload hands it to the hooks: access-denied fields gone.
    const writable = (key: string) =>
      !['importFingerprint', 'importFingerprintFields', 'importKey', 'openImportConflict'].includes(key)
    const old = Object.fromEntries(Object.entries(current).filter(([key]) => writable(key)))
    let result: Record<string, unknown> = { ...old, headword: 'der Mann (old)', measures: { perMillion: 2 } }
    for (const hook of hooks as BeforeChange[]) {
      result = await hook({
        collection: Words,
        context: { isRestoringVersion: true },
        data: result,
        operation: 'update',
        originalDoc: current,
        req: { context: { isRestoringVersion: true }, query: { draft: 'true' } } as unknown as PayloadRequest,
      } as unknown as Parameters<BeforeChange>[0])
    }

    expect(result).toMatchObject({
      edited: true,
      headword: 'der Mann (old)',
      importFingerprint: fingerprint,
      importFingerprintFields: ['headword'],
      importKey: 'Mann|noun',
      measures: { frequency: 120, perMillion: 2 },
      openImportConflict: true,
    })
  })

  test('a save outside the import keeps the import bookkeeping as stored, whatever it carries', async () => {
    // The stored word is unedited; a save carrying another fingerprint cannot make it edited.
    expect(await editedAfterSave({ ...imported, _status: 'published', importFingerprint: 'stale' })).toBe(false)
  })

  test('is on for a word imported before fingerprints: nobody can tell whether it was edited', async () => {
    const legacy = { ...imported, _status: 'published', importFingerprint: null }
    expect(await editedAfterSave(legacy, undefined, { ...legacy, id: 1 })).toBe(true)
  })

  test('stays off for a word written in Vashabid, which has no fingerprint', async () => {
    const own = { ...imported, _status: 'published', headword: 'x', importFingerprint: null, importKey: null }
    expect(await editedAfterSave(own, undefined, { ...own, id: 1 })).toBe(false)
  })
})
