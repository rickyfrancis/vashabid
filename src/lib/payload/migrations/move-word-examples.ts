import { sql, type MigrateUpArgs } from '@payloadcms/db-postgres'

/**
 * Issue #23: a word's embedded examples (the hand-written seed era's
 * `words.examples`) move to the Examples collection, before the migration
 * drops the embedded field. Each becomes an example written in Vashabid (no
 * import key): its German sentence, its English explanation as the English
 * translation, its word, its position among the word's examples, the kind
 * "learner sentence" and the word's publishing status, with one version row
 * as Payload writes on create. Examples have no Bangla field yet (a later
 * field): each Bangla explanation that cannot move is logged with its word,
 * never dropped silently.
 *
 * Only the words' current rows move; the embedded examples of older word
 * versions go with the field.
 */
export async function moveEmbeddedWordExamples({ db, payload }: Pick<MigrateUpArgs, 'db' | 'payload'>): Promise<void> {
  const bangla = await db.execute(sql`
    SELECT w."slug", btrim(e."german_sentence") AS "german_sentence", e."bangla_explanation"
    FROM "words_examples" e JOIN "words" w ON w."id" = e."_parent_id"
    WHERE btrim(coalesce(e."bangla_explanation", '')) <> ''
    ORDER BY w."slug", e."_order";
  `)
  for (const row of bangla.rows as { bangla_explanation: string; german_sentence: string; slug: string }[]) {
    payload.logger.warn(
      `Word ${row.slug}: the Bangla explanation of the example "${row.german_sentence}" was not moved (examples have no Bangla field yet): ${row.bangla_explanation}`,
    )
  }

  await db.execute(sql`
    WITH moved AS (
      INSERT INTO "examples" (
        "german_sentence", "english_translation", "word_id", "kind", "order", "lifecycle_status",
        "has_recording", "edited", "open_import_conflict", "archived_by_import", "_status", "created_at", "updated_at"
      )
      SELECT
        btrim(e."german_sentence"), nullif(btrim(coalesce(e."english_explanation", '')), ''), e."_parent_id",
        'learner-sentence', e."_order" - 1, 'active', false, false, false, false,
        coalesce(w."_status"::text, 'draft')::"enum_examples_status", now(), now()
      FROM "words_examples" e JOIN "words" w ON w."id" = e."_parent_id"
      WHERE btrim(coalesce(e."german_sentence", '')) <> ''
      ORDER BY e."_parent_id", e."_order"
      RETURNING *
    )
    INSERT INTO "_examples_v" (
      "parent_id", "version_german_sentence", "version_english_translation", "version_word_id", "version_kind",
      "version_order", "version_lifecycle_status", "version_has_recording", "version_edited",
      "version_open_import_conflict", "version_archived_by_import", "version__status", "version_created_at",
      "version_updated_at", "created_at", "updated_at", "latest"
    )
    SELECT
      "id", "german_sentence", "english_translation", "word_id", 'learner-sentence', "order", 'active', false,
      false, false, false, "_status"::text::"enum__examples_v_version_status", "created_at", "updated_at",
      "created_at", "updated_at", true
    FROM moved;
  `)
}
