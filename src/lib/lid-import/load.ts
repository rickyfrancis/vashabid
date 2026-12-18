import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'

import { imageFileName, imageTypeOf } from '../../../collections/media/image-files'
import { mediaDirectory } from '../../../collections/media/directory'
import { withDocumentLock } from '../worter-import/conflict-lock'
import { canonicalJson } from '../worter-import/fingerprint'
import { loadImportedCollection, type CollectionLoadResult } from '../worter-import/update-rules'
import { exampleCatalogueFolder, formatCatalogueFindings, hasCatalogueErrors, readCatalogue, type Catalogue, type CatalogueQuestion } from './catalogue'
import { importedLidQuestions, type LidQuestionRow, type StoredPicture } from './imported-questions'

/** The folder in `MEDIA_DIR` that holds the pictures of catalogue questions. The route for images does not reach into folders. */
export const LID_PICTURES_FOLDER = 'lid-pictures'

export const lidPicturesFolder = (): string => path.resolve(mediaDirectory(), LID_PICTURES_FOLDER)

export type CatalogueImportResult = Pick<CollectionLoadResult, 'archived' | 'conflicts' | 'counts'>

/** A picture of the folder in the private folder, named by its hash: the same picture is never written twice. */
function keptPicture(directory: string, picture: NonNullable<CatalogueQuestion['picture']>): StoredPicture {
  const data = readFileSync(path.join(directory, picture.file))
  const mimeType = imageTypeOf(data)
  if (!mimeType) throw new Error(`${picture.file} is not a picture`)
  const name = imageFileName(createHash('sha256').update(data).digest('hex'), mimeType)
  const target = path.join(lidPicturesFolder(), name)
  if (!existsSync(target)) {
    mkdirSync(lidPicturesFolder(), { mode: 0o700, recursive: true })
    const half = `${target}.${process.pid}.part`
    copyFileSync(path.join(directory, picture.file), half)
    renameSync(half, target)
  }
  return { alt: picture.alt, credit: picture.credit ?? null, file: name, mimeType }
}

/**
 * Brings the catalogue in by the re-import rules (ADR 0001, 0008): a question that left the folder is retired, an edited
 * one kept and reported. A catalogue with errors writes nothing. Two imports at once run one after the other.
 */
export async function loadCatalogue(payload: Payload, catalogue: Catalogue): Promise<CatalogueImportResult> {
  if (hasCatalogueErrors(catalogue)) throw new Error(`The question catalogue has errors:\n${formatCatalogueFindings(catalogue)}`)
  return withImportLock(payload, () => loadLocked(payload, catalogue, true))
}

/**
 * Brings in the invented example, retiring nothing, unless the database holds questions of another catalogue: then null.
 * Asked under the import's lock, so an import that is running counts as well.
 */
export async function loadExampleCatalogue(payload: Payload): Promise<CatalogueImportResult | null> {
  const catalogue = readCatalogue(exampleCatalogueFolder)
  return withImportLock(payload, async () => {
    const { totalDocs } = await payload.count({
      collection: 'lid-questions',
      overrideAccess: true,
      where: { importKey: { not_in: catalogue.questions.map(({ key }) => key) } },
    })
    return totalDocs > 0 ? null : loadLocked(payload, catalogue, false)
  })
}

const withImportLock = <T>(payload: Payload, work: () => Promise<T>) => withDocumentLock(payload, 'lid-catalogue-import', work)

async function loadLocked(payload: Payload, catalogue: Catalogue, archiveMissing: boolean): Promise<CatalogueImportResult> {
  const rows: LidQuestionRow[] = catalogue.questions.map((question) => ({
    importKey: question.key,
    picture: question.picture ? keptPicture(catalogue.directory, question.picture) : null,
    question,
  }))
  const version = createHash('sha256').update(canonicalJson(rows)).digest('hex').slice(0, 12)
  const { archived, conflicts, counts } = await loadImportedCollection(payload, importedLidQuestions, rows, {
    archiveMissing,
    importKeyIDs: {},
    worterVersion: version,
  })
  return { archived, conflicts, counts }
}

/** What the import did, as the command prints it. */
export function formatCatalogueImport({ archived, conflicts, counts }: CatalogueImportResult): string {
  const list = (heading: string, lines: string[]) => (lines.length > 0 ? [heading, ...lines.map((line) => `  ${line}`)] : [])
  return [
    `Catalogue questions: ${counts.inBundle} in the folder, ${counts.created} created, ${counts.updated} updated, ` +
      `${counts.untouched} untouched, ${archived.length} retired, ${counts.conflicts} import conflicts.`,
    ...list(
      'Edited in Vashabid, and the folder brings other values: kept as they are. Settle each import conflict in the admin area:',
      conflicts.map(({ importKey, title }) => `${importKey} (${title})`),
    ),
    ...list('Retired, because they are no longer in the folder:', archived.map(({ importKey, title }) => `${importKey} (${title})`)),
  ].join('\n')
}
