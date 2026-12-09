import { sql, type MigrateDownArgs } from '@payloadcms/db-postgres'

import { importedExamples } from '../../worter-import/examples'
import { fingerprintFields, importFingerprint } from '../../worter-import/fingerprint'
import { isEdited } from '../../worter-import/imported-collection'

type Data = Record<string, unknown>

/** The fields #31 added to an example's imported values. */
const grammarFields = ['allWordsMaxBatch', 'grammarTopic', 'grammarTopics'] as const

export interface FingerprintRewrite {
  /** The example. */
  id: number
  importFingerprint: string
  importFingerprintFields: string[]
  /** The fingerprint it had: only rows (the example's and its versions') that still hold it are rewritten. */
  previousFingerprint: string
}

function coversGrammar(fields: unknown): boolean {
  return Array.isArray(fields) && fields.some((field) => (grammarFields as readonly string[]).includes(field))
}

/**
 * Rolling back #31 drops the grammar fields, which an example's fingerprint
 * covers once #31's import wrote it. Left as it is, every such example would
 * count as edited under #23's code. So each unedited word example whose
 * fingerprint covers a grammar field gets the fingerprint #23's code takes of
 * it: over its values without the grammar fields. An edited example keeps its
 * fingerprint (still edited); grammar examples are deleted by the rollback.
 */
export function planFingerprintsWithoutGrammar(docs: readonly Data[]): FingerprintRewrite[] {
  return docs.flatMap((doc) => {
    if (!doc.importKey || doc.grammarTopic || !coversGrammar(doc.importFingerprintFields)) return []
    if (isEdited(importedExamples, doc)) return []
    const values = importedExamples.importedValues(doc)
    for (const field of grammarFields) delete values[field]
    return [
      {
        id: doc.id as number,
        importFingerprint: importFingerprint(values),
        importFingerprintFields: fingerprintFields(values),
        previousFingerprint: doc.importFingerprint as string,
      },
    ]
  })
}

const BATCH = 1000

/**
 * Reads every imported example's latest version through Payload (as the
 * import does) and rewrites the planned fingerprints on the example's row and
 * on its version rows that hold the previous one. Runs in the down migration
 * before the grammar columns go.
 */
export async function rewriteFingerprintsWithoutGrammar({ db, payload, req }: MigrateDownArgs): Promise<number> {
  const { docs } = await payload.find({
    collection: 'examples',
    depth: 0,
    draft: true,
    overrideAccess: true,
    pagination: false,
    req,
    where: { importKey: { exists: true } },
  })
  const rewrites = planFingerprintsWithoutGrammar(docs as unknown as Data[])
  for (let start = 0; start < rewrites.length; start += BATCH) {
    const rows = sql.join(
      rewrites
        .slice(start, start + BATCH)
        .map(
          (rewrite) =>
            sql`(${rewrite.id}::integer, ${rewrite.previousFingerprint}::varchar, ${rewrite.importFingerprint}::varchar, ${JSON.stringify(rewrite.importFingerprintFields)}::jsonb)`,
        ),
      sql`, `,
    )
    await db.execute(sql`
      UPDATE "examples" AS e SET "import_fingerprint" = r.fingerprint, "import_fingerprint_fields" = r.fields
      FROM (VALUES ${rows}) AS r(id, previous, fingerprint, fields)
      WHERE e."id" = r.id AND e."import_fingerprint" = r.previous`)
    // One statement per query: node-postgres refuses several with parameters.
    await db.execute(sql`
      UPDATE "_examples_v" AS v
      SET "version_import_fingerprint" = r.fingerprint, "version_import_fingerprint_fields" = r.fields
      FROM (VALUES ${rows}) AS r(id, previous, fingerprint, fields)
      WHERE v."parent_id" = r.id AND v."version_import_fingerprint" = r.previous`)
  }
  return rewrites.length
}
