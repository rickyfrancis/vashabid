import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'

import { imageFileName, imageTypeOf } from '../../../collections/media/image-files'
import { canonicalJson } from '../worter-import/fingerprint'
import { examCollections, type ExamCollection } from '../worter-import/imported-slugs'
import { importWrite, loadImportedCollection, type CollectionLoadResult } from '../worter-import/update-rules'
import { formatFindings, hasErrors, type ExamBundle } from './bundle'
import { importedExamForms, importedExamTasks, type ExamTaskRow } from './imported-exam'
import type { ExamPhoto, ExamTaskFile } from './schema'

interface LoadedCollection extends Pick<CollectionLoadResult, 'archived' | 'conflicts' | 'counts'> {
  collection: ExamCollection
}

export interface ExamImportResult {
  collections: LoadedCollection[]
  /** Documents an editor has changed and the folder brings nothing new for: kept as they are. */
  edited: { importKey: string; title: string }[]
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
 * what it wrote, and the next one finishes it.
 */
export async function loadExamBundle(
  payload: Payload,
  bundle: ExamBundle,
  { archiveMissing = true }: { archiveMissing?: boolean } = {},
): Promise<ExamImportResult> {
  if (hasErrors(bundle)) throw new Error(`The exam bundle has errors:\n${formatFindings(bundle)}`)
  const version = createHash('sha256').update(canonicalJson([bundle.tasks, bundle.forms])).digest('hex').slice(0, 12)

  const taskRows: ExamTaskRow[] = []
  for (const task of bundle.tasks) taskRows.push(await taskRow(payload, bundle.directory, task))
  const tasks = await loadImportedCollection(payload, importedExamTasks, taskRows, {
    archiveMissing,
    importKeyIDs: {},
    worterVersion: version,
  })
  const formRows = bundle.forms.map((form) => ({ form, importKey: form.key }))
  const forms = await loadImportedCollection(payload, importedExamForms, formRows, {
    archiveMissing,
    importKeyIDs: { 'exam-tasks': tasks.ids },
    worterVersion: version,
  })

  return {
    collections: [
      { collection: 'exam-tasks', ...tasks },
      { collection: 'exam-forms', ...forms },
    ],
    edited: await keptEdits(payload, new Set([...tasks.ids.keys(), ...forms.ids.keys()])),
  }
}

async function keptEdits(payload: Payload, inBundle: ReadonlySet<string>): Promise<ExamImportResult['edited']> {
  const kept: ExamImportResult['edited'] = []
  for (const collection of examCollections) {
    const { docs } = await payload.find({
      collection,
      depth: 0,
      draft: true,
      overrideAccess: true,
      pagination: false,
      select: { importKey: true, title: true },
      where: { and: [{ edited: { equals: true } }, { openImportConflict: { not_equals: true } }] },
    })
    for (const { importKey, title } of docs) if (importKey && inBundle.has(importKey)) kept.push({ importKey, title })
  }
  return kept
}

const labels: Record<ExamCollection, string> = { 'exam-forms': 'Exam forms', 'exam-tasks': 'Exam tasks' }

/** What the import did, as the command prints it. */
export function formatExamImport({ collections, edited }: ExamImportResult): string {
  const list = (heading: string, documents: { importKey: string; title: string }[]) =>
    documents.length > 0 ? [heading, ...documents.map(({ importKey, title }) => `  ${importKey} (${title})`)] : []
  return [
    ...collections.map(
      ({ collection, counts }) =>
        `${labels[collection]}: ${counts.inBundle} in the folder, ${counts.created} created, ${counts.updated} updated, ` +
        `${counts.untouched} untouched, ${counts.archived} retired, ${counts.conflicts} import conflicts.`,
    ),
    ...list(
      'Edited in Vashabid, and the folder brings other values: kept as they are. Settle each import conflict in the admin area:',
      collections.flatMap(({ conflicts }) => conflicts),
    ),
    ...list('Edited in Vashabid, and kept as they are:', edited),
    ...list('Retired, because they are no longer in the folder:', collections.flatMap(({ archived }) => archived)),
  ].join('\n')
}
