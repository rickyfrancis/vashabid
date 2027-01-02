import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'

import type { ExamKey } from '../../features/exams/registry'
import { imageFileName, imageTypeOf } from '../../../collections/media/image-files'
import { loadBundleAudio, withStoredStudyAudio, type AudioImport } from '../exam-audio/load-audio'
import { withDocumentLock } from '../worter-import/conflict-lock'
import { canonicalJson } from '../worter-import/fingerprint'
import { examCollections, type ExamCollection } from '../worter-import/imported-slugs'
import { importWrite, loadImportedCollection, type CollectionLoadResult } from '../worter-import/update-rules'
import { formatFindings, hasErrors, type ExamBundle } from './bundle'
import {
  importedExamForms,
  importedExamPhrases,
  importedExamStrategyPages,
  importedExamStudyLetters,
  importedExamTasks,
  type ExamTaskRow,
} from './imported-exam'
import { strategyPageKey } from './study-schema'
import type { ExamPhoto, ExamTaskFile } from './schema'

interface LoadedCollection extends Pick<CollectionLoadResult, 'archived' | 'conflicts' | 'counts'> {
  collection: ExamCollection
}

interface Named {
  importKey: string
  title: string
}

export interface ExamImportResult {
  /** The audio of the listening tasks (#146). */
  audio: AudioImport
  /** Study letter sentences that have a recording now (#197); null for a bundle without study letters. */
  studyAudio: null | number
  collections: LoadedCollection[]
  /** Documents an editor has changed and the folder brings nothing new for: kept as they are. */
  edited: Named[]
  /** Items that name a grammar topic (#147) no grammar topic has as its import key: they get no link. Items count from 1. */
  unknownGrammarTopics: { item: number; task: string; topic: string }[]
  /**
   * Documents that left the folder and that learners still get: they have an
   * editor's unpublished draft, and the import archives only that (ADR 0001).
   */
  stillPublished: Named[]
}

/**
 * The stored image of a photo, uploaded the first time. Its file name holds
 * a hash of the picture with its description and credit: a photo that
 * changes in the folder is a new image, and an editor's correction on the
 * stored one stays.
 */
async function storedPhoto(payload: Payload, directory: string, photo: ExamPhoto): Promise<number> {
  const data = readFileSync(path.join(directory, photo.file))
  const hash = createHash('sha256').update(data).update(canonicalJson([photo.alt, photo.credit])).digest('hex').slice(0, 16)
  const { docs } = await payload.find({
    collection: 'media',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    // Payload adds a number to a name whose file is already there.
    where: { filename: { like: `exam-${hash}` } },
  })
  if (docs[0]) return docs[0].id
  const type = imageTypeOf(data)
  if (!type) throw new Error(`${photo.file} is not a picture`)
  const created = await payload.create({
    ...importWrite,
    collection: 'media',
    data: { alt: photo.alt, source: photo.credit },
    file: { data, mimetype: type, name: imageFileName(`exam-${hash}`, type), size: data.length },
  })
  return created.id
}

async function taskRow(payload: Payload, directory: string, file: ExamTaskFile): Promise<ExamTaskRow> {
  const task = file.part === 'sprechen-2' ? { ...file, photo: await storedPhoto(payload, directory, file.photo) } : file
  return { importKey: file.key, task }
}

/**
 * Brings an exam bundle in by the re-import rules of the Wörter import
 * (ADR 0001, 0008): the tasks first, then the forms that point at them. A
 * bundle with errors writes nothing. An import that stops half-way leaves
 * what it wrote, and the next one finishes it. Two imports at once run one
 * after the other.
 */
export async function loadExamBundle(payload: Payload, bundle: ExamBundle): Promise<ExamImportResult> {
  if (hasErrors(bundle)) throw new Error(`The exam bundle has errors:\n${formatFindings(bundle)}`)
  return withImportLock(payload, () => loadLocked(payload, bundle, true))
}

/**
 * Brings in the example bundle, retiring nothing, unless the database holds
 * exam tasks of another bundle: then null. Asked under the import's lock, so
 * an import that is running counts as well.
 */
export async function loadExampleBundle(payload: Payload, bundle: ExamBundle): Promise<ExamImportResult | null> {
  return withImportLock(payload, async () => {
    const { totalDocs } = await payload.count({
      collection: 'exam-tasks',
      overrideAccess: true,
      where: { and: [{ exam: { equals: bundle.exam } }, { importKey: { exists: true } }, { importKey: { not_in: bundle.tasks.map(({ key }) => key) } }] },
    })
    return totalDocs > 0 ? null : loadLocked(payload, bundle, false)
  })
}

/** One exam import at a time. The lock's transaction only holds the lock: every write keeps its own, so what is written stays. */
const withImportLock = <T>(payload: Payload, work: () => Promise<T>) => withDocumentLock(payload, 'exam-import', work)

/**
 * A short name for the bundle's content, kept with what the import writes. Study letters and strategy pages are in it
 * only where there are some, so a bundle without them keeps the version it had before they existed.
 */
export function bundleVersion(bundle: ExamBundle): string {
  const content: unknown[] = [bundle.tasks, bundle.forms, bundle.phrases]
  if (bundle.studyLetters.length > 0) content.push({ studyLetters: bundle.studyLetters })
  if (bundle.strategyPages.length > 0) content.push({ strategyPages: bundle.strategyPages })
  return createHash('sha256').update(canonicalJson(content)).digest('hex').slice(0, 12)
}

async function loadLocked(payload: Payload, bundle: ExamBundle, archiveMissing: boolean): Promise<ExamImportResult> {
  const version = bundleVersion(bundle)
  const { exam } = bundle

  const taskRows: ExamTaskRow[] = []
  for (const task of bundle.tasks) taskRows.push(await taskRow(payload, bundle.directory, task))
  const tasks = await loadImportedCollection(payload, importedExamTasks, taskRows, {
    archiveMissing,
    exam,
    importKeyIDs: {},
    worterVersion: version,
  })
  const formRows = bundle.forms.map((form) => ({ form, importKey: form.key }))
  const forms = await loadImportedCollection(payload, importedExamForms, formRows, {
    archiveMissing,
    exam,
    importKeyIDs: { 'exam-tasks': tasks.ids },
    worterVersion: version,
  })

  const phraseRows = bundle.phrases.map((phrase) => ({ importKey: phrase.key, phrase }))
  const phrases = await loadImportedCollection(payload, importedExamPhrases, phraseRows, {
    archiveMissing,
    exam,
    importKeyIDs: {},
    worterVersion: version,
  })

  const recorded = withStoredStudyAudio(bundle.directory, bundle.studyLetters)
  const studyLetters = await loadImportedCollection(
    payload,
    importedExamStudyLetters,
    recorded.letters.map((letter) => ({ importKey: letter.key, letter })),
    { archiveMissing, exam, importKeyIDs: {}, worterVersion: version },
  )
  const strategyPages = await loadImportedCollection(
    payload,
    importedExamStrategyPages,
    bundle.strategyPages.map((page) => ({ importKey: strategyPageKey(page), page })),
    { archiveMissing, exam, importKeyIDs: {}, worterVersion: version },
  )

  const inBundle = new Set([...tasks.ids.keys(), ...forms.ids.keys(), ...phrases.ids.keys(), ...studyLetters.ids.keys(), ...strategyPages.ids.keys()])
  return {
    audio: await loadBundleAudio(payload, bundle.directory, tasks.ids, exam),
    studyAudio: bundle.studyLetters.length > 0 ? recorded.sentences : null,
    collections: [
      { collection: 'exam-tasks', ...tasks },
      { collection: 'exam-forms', ...forms },
      { collection: 'exam-phrases', ...phrases },
      { collection: 'exam-study-letters', ...studyLetters },
      { collection: 'exam-strategy-pages', ...strategyPages },
    ],
    edited: await keptEdits(payload, inBundle, exam),
    unknownGrammarTopics: await unknownGrammarTopics(payload, bundle.tasks),
    stillPublished: archiveMissing ? await missingButPublished(payload, inBundle, exam) : [],
  }
}

type Data = Record<string, unknown>

/** The items whose grammar topic (#147) is not the import key of any grammar topic here. */
async function unknownGrammarTopics(payload: Payload, tasks: readonly ExamTaskFile[]): Promise<ExamImportResult['unknownGrammarTopics']> {
  const named = tasks.flatMap((task) =>
    'items' in task ? task.items.flatMap((item, index) => (item.grammarTopic ? [{ item: index + 1, task: task.key, topic: item.grammarTopic }] : [])) : [],
  )
  if (named.length === 0) return []
  const { docs } = await payload.find({
    collection: 'grammar-topics',
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true },
    where: { importKey: { in: [...new Set(named.map(({ topic }) => topic))] } },
  })
  const known = new Set(docs.map(({ importKey }) => importKey))
  return named.filter(({ topic }) => !known.has(topic))
}

/** The field a document of the exam collections is named by. */
const titleField: Record<ExamCollection, string> = {
  'exam-forms': 'title',
  'exam-phrases': 'german',
  'exam-strategy-pages': 'title',
  'exam-study-letters': 'title',
  'exam-tasks': 'title',
}
const named = (collection: ExamCollection, doc: Data): Named => ({ importKey: String(doc.importKey), title: String(doc[titleField[collection]] ?? '') })

/** After the import has archived what is missing, what is still published and active has the archiving on a draft. */
async function missingButPublished(payload: Payload, inBundle: ReadonlySet<string>, exam: ExamKey): Promise<Named[]> {
  const published: Named[] = []
  for (const collection of examCollections) {
    const { docs } = await payload.find({
      collection,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { importKey: true, [titleField[collection]]: true } as never,
      where: {
        and: [
          { exam: { equals: exam } },
          { importKey: { exists: true } },
          { _status: { equals: 'published' } },
          { lifecycleStatus: { equals: 'active' } },
        ],
      },
    })
    for (const doc of docs as Data[]) if (doc.importKey && !inBundle.has(String(doc.importKey))) published.push(named(collection, doc))
  }
  return published
}

async function keptEdits(payload: Payload, inBundle: ReadonlySet<string>, exam: ExamKey): Promise<Named[]> {
  const kept: Named[] = []
  for (const collection of examCollections) {
    const { docs } = await payload.find({
      collection,
      depth: 0,
      draft: true,
      overrideAccess: true,
      pagination: false,
      select: { importKey: true, [titleField[collection]]: true } as never,
      where: { and: [{ exam: { equals: exam } }, { edited: { equals: true } }, { openImportConflict: { not_equals: true } }] },
    })
    for (const doc of docs as Data[]) if (doc.importKey && inBundle.has(String(doc.importKey))) kept.push(named(collection, doc))
  }
  return kept
}

const labels: Record<ExamCollection, string> = {
  'exam-forms': 'Exam forms',
  'exam-phrases': 'Exam phrases',
  'exam-strategy-pages': 'Strategy pages',
  'exam-study-letters': 'Study letters',
  'exam-tasks': 'Exam tasks',
}

/** What the import did, as the command prints it. */
export function formatExamImport({ audio, collections, edited, stillPublished, studyAudio, unknownGrammarTopics: unknown }: ExamImportResult): string {
  const published = new Set(stillPublished.map(({ importKey }) => importKey))
  const retired = ({ archived }: LoadedCollection) => archived.filter(({ importKey }) => !published.has(importKey))
  const list = (heading: string, documents: Named[]) =>
    documents.length > 0 ? [heading, ...documents.map(({ importKey, title }) => `  ${importKey} (${title})`)] : []
  return [
    ...collections.map((loaded) => {
      const { collection, counts } = loaded
      return (
        `${labels[collection]}: ${counts.inBundle} in the folder, ${counts.created} created, ${counts.updated} updated, ` +
        `${counts.untouched} untouched, ${retired(loaded).length} retired, ${counts.conflicts} import conflicts.`
      )
    }),
    `Audio: ${audio.withAudio} listening tasks with audio, ${audio.stored} stored, ${audio.unchanged} unchanged, ${audio.removed} removed.`,
    ...(studyAudio === null ? [] : [`Study letter audio: ${studyAudio} sentences.`]),
    ...list(
      'Edited in Vashabid, and the folder brings other values: kept as they are. Settle each import conflict in the admin area:',
      collections.flatMap(({ conflicts }) => conflicts),
    ),
    ...list('Edited in Vashabid, and kept as they are:', edited),
    ...list('Retired, because they are no longer in the folder:', collections.flatMap(retired)),
    ...list(
      'No longer in the folder, but still published, because of an unpublished draft: learners get them until somebody publishes the draft, or discards it and imports again:',
      stillPublished,
    ),
    ...(unknown.length > 0
      ? ['No grammar topic with this key, so no link to one:', ...unknown.map(({ item, task, topic }) => `  ${task} item ${item}: ${topic}`)]
      : []),
  ].join('\n')
}
