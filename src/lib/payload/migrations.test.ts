import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

import {
  feedbackContentTypes,
  feedbackStatuses,
  feedbackTypes,
} from '../../features/feedback/constants'
import { situationTypes } from '../../features/scenarios/constants'

const migration = readFileSync(
  path.resolve(
    process.cwd(),
    'migrations/20260826_220331_phase_10_related_words.ts',
  ),
  'utf8',
)

const grammarMigration = readFileSync(
  path.resolve(
    process.cwd(),
    'migrations/20260905_114923_phase_12_grammar_topics.ts',
  ),
  'utf8',
)

const scenarioMigration = readFileSync(
  path.resolve(
    process.cwd(),
    'migrations/20260905_223054_phase_13_scenarios.ts',
  ),
  'utf8',
)

const feedbackMigration = readFileSync(
  path.resolve(
    process.cwd(),
    'migrations/20260910_001218_phase_15_feedback.ts',
  ),
  'utf8',
)

const learnerProfilesMigration = readFileSync(
  path.resolve(
    process.cwd(),
    'migrations/20260910_210452_phase_16_learner_accounts.ts',
  ),
  'utf8',
)

const scenarioTables = [
  'scenarios',
  'scenarios_rels',
  'scenarios_dialogue',
  'scenarios_english_cultural_notes',
  'scenarios_bangla_cultural_notes',
  '_scenarios_v',
  '_scenarios_v_rels',
  '_scenarios_v_version_dialogue',
  '_scenarios_v_version_english_cultural_notes',
  '_scenarios_v_version_bangla_cultural_notes',
]

const grammarTables = [
  'grammar_topics',
  'grammar_topics_rels',
  'grammar_topics_examples',
  'grammar_topics_english_common_mistakes',
  'grammar_topics_bangla_common_mistakes',
  '_grammar_topics_v',
  '_grammar_topics_v_rels',
  '_grammar_topics_v_version_examples',
  '_grammar_topics_v_version_english_common_mistakes',
  '_grammar_topics_v_version_bangla_common_mistakes',
]

describe('Phase 10 related-word migration', () => {
  test('adds indexed self-relationships to current and versioned words', () => {
    expect(migration).toContain(
      'ALTER TABLE "words_rels" ADD COLUMN "words_id" integer',
    )
    expect(migration).toContain(
      'ALTER TABLE "_words_v_rels" ADD COLUMN "words_id" integer',
    )
    expect(migration).toContain('REFERENCES "public"."words"("id")')
    expect(migration).toContain('CREATE INDEX "words_rels_words_id_idx"')
    expect(migration).toContain('CREATE INDEX "_words_v_rels_words_id_idx"')
  })

  test('drops both relationship columns, constraints, and indexes', () => {
    expect(migration).toContain(
      'ALTER TABLE "words_rels" DROP CONSTRAINT "words_rels_words_fk"',
    )
    expect(migration).toContain(
      'ALTER TABLE "_words_v_rels" DROP CONSTRAINT "_words_v_rels_words_fk"',
    )
    expect(migration).toContain('DROP INDEX "words_rels_words_id_idx"')
    expect(migration).toContain('DROP INDEX "_words_v_rels_words_id_idx"')
    expect(migration).toContain(
      'ALTER TABLE "words_rels" DROP COLUMN "words_id"',
    )
    expect(migration).toContain(
      'ALTER TABLE "_words_v_rels" DROP COLUMN "words_id"',
    )
  })
})

describe('Phase 12 grammar topics migration', () => {
  test.each(grammarTables)('creates and drops %s', (table) => {
    expect(grammarMigration).toContain(`CREATE TABLE "${table}"`)
    expect(grammarMigration).toContain(`DROP TABLE "${table}" CASCADE`)
  })

  test('creates a drafts-enabled versioned collection with CEFR enums', () => {
    expect(grammarMigration).toContain(
      'CREATE TYPE "public"."enum_grammar_topics_cefr_level"',
    )
    expect(grammarMigration).toContain(
      'CREATE TYPE "public"."enum_grammar_topics_status"',
    )
    expect(grammarMigration).toContain(
      'CREATE TYPE "public"."enum__grammar_topics_v_version_cefr_level"',
    )
    expect(grammarMigration).toContain(
      'DROP TYPE "public"."enum_grammar_topics_cefr_level"',
    )
  })

  test('links locked documents to the new collection in both directions', () => {
    expect(grammarMigration).toContain(
      'ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "grammar_topics_id" integer',
    )
    expect(grammarMigration).toContain(
      'ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "grammar_topics_id"',
    )
  })

  test('tolerates constraints already removed by the cascading table drops', () => {
    expect(grammarMigration).toContain(
      'DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_grammar_topics_fk"',
    )
    expect(grammarMigration).toContain(
      'DROP INDEX IF EXISTS "payload_locked_documents_rels_grammar_topics_id_idx"',
    )
  })
})

describe('Phase 13 scenarios migration', () => {
  test.each(scenarioTables)('creates and drops %s', (table) => {
    expect(scenarioMigration).toContain(`CREATE TABLE "${table}"`)
    expect(scenarioMigration).toContain(`DROP TABLE "${table}" CASCADE`)
  })

  test('creates a drafts-enabled versioned collection with CEFR and situation enums', () => {
    expect(scenarioMigration).toContain(
      'CREATE TYPE "public"."enum_scenarios_cefr_level"',
    )
    expect(scenarioMigration).toContain(
      'CREATE TYPE "public"."enum_scenarios_situation_type"',
    )
    expect(scenarioMigration).toContain(
      'CREATE TYPE "public"."enum_scenarios_status"',
    )
    expect(scenarioMigration).toContain(
      'CREATE TYPE "public"."enum__scenarios_v_version_situation_type"',
    )
    expect(scenarioMigration).toContain(
      'DROP TYPE "public"."enum_scenarios_situation_type"',
    )
  })

  test('stores every situation type the application offers', () => {
    for (const situationType of situationTypes) {
      expect(scenarioMigration).toContain(`'${situationType}'`)
    }
  })

  test('relates scenarios to topics, words, and grammar topics', () => {
    expect(scenarioMigration).toContain('"topic_tags_id" integer')
    expect(scenarioMigration).toContain('"words_id" integer')
    expect(scenarioMigration).toContain('"grammar_topics_id" integer')
  })

  test('links locked documents to the new collection in both directions', () => {
    expect(scenarioMigration).toContain(
      'ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "scenarios_id" integer',
    )
    expect(scenarioMigration).toContain(
      'ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "scenarios_id"',
    )
  })

  test('tolerates constraints already removed by the cascading table drops', () => {
    expect(scenarioMigration).toContain(
      'DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_scenarios_fk"',
    )
    expect(scenarioMigration).toContain(
      'DROP INDEX IF EXISTS "payload_locked_documents_rels_scenarios_id_idx"',
    )
  })
})

describe('Phase 15 feedback migration', () => {
  test.each(['feedback', 'feedback_rels'])('creates and drops %s', (table) => {
    expect(feedbackMigration).toContain(`CREATE TABLE "${table}"`)
    expect(feedbackMigration).toContain(`DROP TABLE "${table}" CASCADE`)
  })

  test('creates an unversioned collection, with no drafts table or status enum', () => {
    expect(feedbackMigration).not.toContain('CREATE TABLE "_feedback_v"')
    expect(feedbackMigration).not.toContain('enum_feedback__status')
  })

  test.each([
    'enum_feedback_content_type',
    'enum_feedback_feedback_type',
    'enum_feedback_status',
    'enum_feedback_submitter_locale',
  ])('creates and drops the %s enum', (enumName) => {
    expect(feedbackMigration).toContain(`CREATE TYPE "public"."${enumName}"`)
    expect(feedbackMigration).toContain(`DROP TYPE "public"."${enumName}"`)
  })

  test('stores every content type, problem type, and status the app offers', () => {
    for (const value of [
      ...feedbackContentTypes,
      ...feedbackTypes,
      ...feedbackStatuses,
    ]) {
      expect(feedbackMigration).toContain(`'${value}'`)
    }
  })

  test('defaults new submissions to the new status in the database too', () => {
    expect(feedbackMigration).toContain(
      `"status" "enum_feedback_status" DEFAULT 'new' NOT NULL`,
    )
  })

  test('relates a report to each collection a reader can report on', () => {
    expect(feedbackMigration).toContain('"words_id" integer')
    expect(feedbackMigration).toContain('"grammar_topics_id" integer')
    expect(feedbackMigration).toContain('"scenarios_id" integer')
  })

  test('keeps the slug snapshot required so a deleted target still reads', () => {
    expect(feedbackMigration).toContain('"related_slug" varchar NOT NULL')
  })

  test('clears the moderator reference instead of deleting the report', () => {
    expect(feedbackMigration).toContain(
      'FOREIGN KEY ("handled_by_id") REFERENCES "public"."users"("id") ON DELETE set null',
    )
  })

  test.each([
    'feedback_content_type_idx',
    'feedback_feedback_type_idx',
    'feedback_related_slug_idx',
    'feedback_status_idx',
  ])('indexes %s for the moderation queue', (index) => {
    expect(feedbackMigration).toContain(`CREATE INDEX "${index}"`)
  })

  test('links locked documents to the new collection in both directions', () => {
    expect(feedbackMigration).toContain(
      'ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "feedback_id" integer',
    )
    expect(feedbackMigration).toContain(
      'ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "feedback_id"',
    )
  })

  test('tolerates constraints already removed by the cascading table drops', () => {
    expect(feedbackMigration).toContain(
      'DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_feedback_fk"',
    )
    expect(feedbackMigration).toContain(
      'DROP INDEX IF EXISTS "payload_locked_documents_rels_feedback_id_idx"',
    )
  })
})

describe('phase 16 learner accounts migration', () => {
  test('creates the learner profiles table', () => {
    expect(learnerProfilesMigration).toContain(
      'CREATE TABLE "learner_profiles"',
    )
    expect(learnerProfilesMigration).toContain(
      'DROP TABLE IF EXISTS "learner_profiles" CASCADE',
    )
  })

  test('enforces one profile per learner in the database, not just in a hook', () => {
    expect(learnerProfilesMigration).toContain(
      'CREATE UNIQUE INDEX "learner_profiles_user_idx"',
    )
  })

  test.each([
    'primary_support_language',
    'secondary_support_language',
    'learning_goal',
    'practice_style',
    'daily_study_target',
    'german_level',
  ])('creates and drops the %s enum', (name) => {
    expect(learnerProfilesMigration).toContain(
      `CREATE TYPE "public"."enum_learner_profiles_${name}"`,
    )
    expect(learnerProfilesMigration).toContain(
      `DROP TYPE IF EXISTS "public"."enum_learner_profiles_${name}"`,
    )
  })

  test('keeps the profile owner required', () => {
    expect(learnerProfilesMigration).toContain('"user_id" integer NOT NULL')
  })

  test('leaves the completion stamp nullable, since it is set only once', () => {
    expect(learnerProfilesMigration).toMatch(
      /"onboarding_completed_at" timestamp\(3\) with time zone,/,
    )
  })

  test('tolerates constraints already removed by the cascading table drop', () => {
    expect(learnerProfilesMigration).toContain(
      'DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_learner_profiles_fk"',
    )
    expect(learnerProfilesMigration).toContain(
      'DROP INDEX IF EXISTS "payload_locked_documents_rels_learner_profiles_id_idx"',
    )
  })

  test('adds no column to users, because identity did not change shape', () => {
    // The onboarding answers went to their own collection; `users` kept only
    // the preferences every role already had.
    expect(learnerProfilesMigration).not.toContain('ALTER TABLE "users" ADD')
  })
})

function readMigrationNamed(suffix: string): string {
  const directory = path.resolve(process.cwd(), 'migrations')
  const file = readdirSync(directory).find((name) =>
    name.endsWith(`_${suffix}.ts`),
  )
  if (!file) throw new Error(`Missing migration *_${suffix}.ts`)
  return readFileSync(path.join(directory, file), 'utf8')
}

const wordIdentityMigration = readMigrationNamed('issue_16_word_identity')
const [wordIdentityUp, wordIdentityDown] =
  wordIdentityMigration.split('export async function down')

describe('issue 16 word identity migration', () => {
  test('keeps stored headwords by renaming the lemma column, not dropping it', () => {
    for (const statement of [
      'ALTER TABLE "words" RENAME COLUMN "lemma" TO "headword"',
      'ALTER TABLE "_words_v" RENAME COLUMN "version_lemma" TO "version_headword"',
      'ALTER INDEX "words_lemma_idx" RENAME TO "words_headword_idx"',
      'ALTER INDEX "_words_v_version_version_lemma_idx" RENAME TO "_words_v_version_version_headword_idx"',
    ]) {
      expect(wordIdentityUp).toContain(statement)
    }
    expect(wordIdentityUp).not.toContain('ADD COLUMN "headword"')
    expect(wordIdentityUp).not.toContain('ADD COLUMN "version_headword"')
  })

  test('backfills the bare lemma from the headword without its article', () => {
    expect(wordIdentityUp).toContain('ALTER TABLE "words" ADD COLUMN "lemma" varchar')
    expect(wordIdentityUp).toContain(
      `UPDATE "words" SET "lemma" = regexp_replace("headword", '^[[:space:]]*(der|die|das)[[:space:]]+', '', 'i')`,
    )
    expect(wordIdentityUp).toContain(
      `UPDATE "_words_v" SET "version_lemma" = regexp_replace("version_headword", '^[[:space:]]*(der|die|das)[[:space:]]+', '', 'i')`,
    )
    expect(wordIdentityUp).toContain('CREATE INDEX "words_lemma_idx"')
    expect(wordIdentityUp).toContain('CREATE INDEX "_words_v_version_version_lemma_idx"')
  })

  test.each([
    ['informal', 'colloquial'],
    ['rude', 'vulgar'],
    ['poetic', 'literary'],
    ['academic', 'formal'],
    ['official', 'formal'],
    ['formal', 'formal'],
    ['slang', 'slang'],
    ['archaic', 'archaic'],
  ])('moves the register %s into the usage label %s', (register, label) => {
    expect(wordIdentityUp).toContain(`WHEN '${register}' THEN '${label}'`)
  })

  test('gives neutral words no usage label and copies versions too', () => {
    expect(wordIdentityUp).not.toContain("WHEN 'neutral'")
    expect(wordIdentityUp).toContain('INSERT INTO "words_usage_labels"')
    expect(wordIdentityUp).toContain('INSERT INTO "_words_v_version_usage_labels"')
    expect(wordIdentityUp.indexOf('INSERT INTO "words_usage_labels"')).toBeLessThan(
      wordIdentityUp.indexOf('ALTER TABLE "words" DROP COLUMN "register"'),
    )
  })

  test('refuses to drop phrase and idiom words silently', () => {
    expect(wordIdentityUp).toContain("RAISE EXCEPTION")
    expect(wordIdentityUp).toContain("'phrase', 'idiom'")
  })

  test('drops the usefulness score', () => {
    expect(wordIdentityUp).toContain('ALTER TABLE "words" DROP COLUMN "usefulness_score"')
    expect(wordIdentityUp).toContain(
      'ALTER TABLE "_words_v" DROP COLUMN "version_usefulness_score"',
    )
  })

  test('reverses every step in down', () => {
    for (const statement of [
      'ALTER TABLE "words" RENAME COLUMN "headword" TO "lemma"',
      'ALTER TABLE "_words_v" RENAME COLUMN "version_headword" TO "version_lemma"',
      'ALTER INDEX "words_headword_idx" RENAME TO "words_lemma_idx"',
      'ALTER TABLE "words" ADD COLUMN "register"',
      'ALTER TABLE "words" ADD COLUMN "usefulness_score" numeric',
      'DROP TABLE "words_usage_labels" CASCADE',
    ]) {
      expect(wordIdentityDown).toContain(statement)
    }
    expect(wordIdentityDown).toContain(`WHEN 'colloquial' THEN 'informal'`)
    expect(wordIdentityDown).toContain("RAISE EXCEPTION")
  })
})

describe('issue 17 Wörter import migration', () => {
  // Found by suffix: the timestamp changes whenever the migration is
  // regenerated on top of a newer main.
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find(
    (name) => name.endsWith('_issue_17_worter_import.ts'),
  )
  const worterImportMigration = readFileSync(
    path.resolve(process.cwd(), 'migrations', file ?? 'missing'),
    'utf8',
  )
  const [up, down] = worterImportMigration.split('export async function down')

  test('adds rank, batch, the import key and the estimated CEFR flag to words, keeping stored words', () => {
    for (const column of ['rank', 'batch', 'import_key', 'cefr_estimated']) {
      expect(up).toContain(`ALTER TABLE "words" ADD COLUMN "${column}"`)
      expect(up).toContain(`ALTER TABLE "_words_v" ADD COLUMN "version_${column}"`)
    }
    expect(up).toContain('CREATE UNIQUE INDEX "words_import_key_idx"')
    expect(up).not.toMatch(/DROP TABLE "words"|DELETE FROM "words"/)
  })

  test('creates the import runs with their counts per collection', () => {
    expect(up).toContain('CREATE TABLE "import_runs"')
    expect(up).toContain('CREATE TABLE "import_runs_counts"')
    for (const count of ['in_bundle', 'created', 'updated', 'archived', 'untouched', 'conflicts']) {
      expect(up).toContain(`"${count}" numeric DEFAULT 0 NOT NULL`)
    }
  })

  test('rolls back: the locked-documents link goes before the tables it points at', () => {
    const dropConstraint = down.indexOf(
      'DROP CONSTRAINT "payload_locked_documents_rels_import_runs_fk"',
    )
    const dropTable = down.indexOf('DROP TABLE "import_runs" CASCADE')

    expect(dropConstraint).toBeGreaterThan(-1)
    expect(dropConstraint).toBeLessThan(dropTable)
    expect(down).toContain('ALTER TABLE "words" DROP COLUMN "import_key"')
  })
})

describe('issue 18 re-import rules migration', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find(
    (name) => name.endsWith('_issue_18_reimport_rules.ts'),
  )
  const reimportMigration = readFileSync(
    path.resolve(process.cwd(), 'migrations', file ?? 'missing'),
    'utf8',
  )
  const [up, down] = reimportMigration.split('export async function down')

  test("adds the import's bookkeeping to words and their versions, keeping stored words", () => {
    for (const column of ['import_fingerprint', 'edited', 'open_import_conflict', 'archived_by_import']) {
      expect(up).toContain(`ALTER TABLE "words" ADD COLUMN "${column}"`)
      expect(up).toContain(`ALTER TABLE "_words_v" ADD COLUMN "version_${column}"`)
    }
    expect(up).toContain('CREATE INDEX "words_edited_idx"')
    expect(up).toContain('CREATE INDEX "words_open_import_conflict_idx"')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('marks words imported before fingerprints as edited, as the import and the save hook classify them', () => {
    expect(up).toContain(
      'UPDATE "words" SET "edited" = true WHERE "import_key" IS NOT NULL AND "import_fingerprint" IS NULL',
    )
    expect(up).toContain(
      'UPDATE "_words_v" SET "version_edited" = true WHERE "version_import_key" IS NOT NULL AND "version_import_fingerprint" IS NULL',
    )
  })

  test('creates the import conflicts and the run lists, and the loaded count', () => {
    expect(up).toContain('CREATE TABLE "import_conflicts"')
    expect(up).toContain('"incoming_values" jsonb NOT NULL')
    expect(up).toContain('CREATE TABLE "import_runs_conflicts"')
    expect(up).toContain('CREATE TABLE "import_runs_archived"')
    expect(up).toContain('ALTER TABLE "import_runs_counts" ADD COLUMN "loaded" numeric DEFAULT 0 NOT NULL')
  })

  test('rolls back: the locked-documents link goes before the tables it points at', () => {
    const dropConstraint = down.indexOf(
      'DROP CONSTRAINT "payload_locked_documents_rels_import_conflicts_fk"',
    )
    const dropTable = down.indexOf('DROP TABLE "import_conflicts" CASCADE')

    expect(dropConstraint).toBeGreaterThan(-1)
    expect(dropConstraint).toBeLessThan(dropTable)
    expect(down).toContain('ALTER TABLE "words" DROP COLUMN "import_fingerprint"')
  })
})

describe('issue 20 word forms and gender rules migration', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find(
    (name) => name.endsWith('_issue_20_word_forms_gender_rules.ts'),
  )
  const formsMigration = readFileSync(
    path.resolve(process.cwd(), 'migrations', file ?? 'missing'),
    'utf8',
  )
  const [up, down] = formsMigration.split('export async function down')

  test('creates the gender rules with their versions', () => {
    expect(up).toContain('CREATE TABLE "gender_rules"')
    expect(up).toContain('CREATE TABLE "_gender_rules_v"')
    expect(up).toContain('CREATE UNIQUE INDEX "gender_rules_import_key_idx"')
  })

  test('adds the noun, adjective and preposition forms to words and their versions, keeping stored words', () => {
    for (const column of ['noun_article', 'noun_genitive', 'noun_gender_rule_id', 'adjective_comparative', 'preposition_contraction_of']) {
      expect(up).toContain(`ALTER TABLE "words" ADD COLUMN "${column}"`)
      expect(up).toContain(`ALTER TABLE "_words_v" ADD COLUMN "version_${column}"`)
    }
    for (const table of ['words_noun_cases', 'words_adjective_declension', '_words_v_version_noun_cases', '_words_v_version_adjective_declension']) {
      expect(up).toContain(`CREATE TABLE "${table}"`)
    }
    // Search by any form (#29) matches these.
    expect(up).toContain('CREATE INDEX "words_noun_cases_form_idx"')
    expect(up).toContain('CREATE INDEX "words_adjective_declension_form_idx"')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the locked-documents link goes before the tables it points at', () => {
    const dropConstraint = down.indexOf(
      'DROP CONSTRAINT "payload_locked_documents_rels_gender_rules_fk"',
    )
    const dropTable = down.indexOf('DROP TABLE "gender_rules" CASCADE')

    expect(dropConstraint).toBeGreaterThan(-1)
    expect(dropConstraint).toBeLessThan(dropTable)
    expect(down).toContain('ALTER TABLE "words" DROP COLUMN "noun_article"')
  })

  test("rolls back a database that imported gender rules: their run and conflict rows go before the enums shrink", () => {
    for (const table of ['import_runs_counts', 'import_runs_conflicts', 'import_runs_archived', 'import_conflicts']) {
      const remove = down.indexOf(`DELETE FROM "${table}" WHERE "collection" = 'gender-rules'`)
      const retype = down.indexOf(`ALTER TABLE "${table}" ALTER COLUMN "collection" SET DATA TYPE text`)
      expect(remove).toBeGreaterThan(-1)
      expect(remove).toBeLessThan(retype)
    }
  })
})

describe('issue 30 grammar topics migration', () => {
  // Found by suffix: the timestamp changes whenever the migration is
  // regenerated on top of a newer main.
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_30_grammar_topics.ts'),
  )
  const source = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = source.split('export async function down')

  test('keeps a stored short rule as the summary by renaming the column, not dropping it', () => {
    for (const statement of [
      'ALTER TABLE "grammar_topics" RENAME COLUMN "short_rule" TO "summary"',
      'ALTER TABLE "_grammar_topics_v" RENAME COLUMN "version_short_rule" TO "version_summary"',
    ]) {
      expect(up).toContain(statement)
    }
    expect(up).not.toContain('ADD COLUMN "summary"')
    expect(up).not.toContain('DROP COLUMN "short_rule"')
    expect(down).toContain('ALTER TABLE "grammar_topics" RENAME COLUMN "summary" TO "short_rule"')
  })

  test('moves a stored English explanation into the explanations before dropping its column', () => {
    const copy = up.indexOf('INSERT INTO "grammar_topics_english_explanations"')
    const versionCopy = up.indexOf('INSERT INTO "_grammar_topics_v_version_english_explanations"')
    expect(copy).toBeGreaterThan(up.indexOf('CREATE TABLE "grammar_topics_english_explanations"'))
    expect(copy).toBeLessThan(up.indexOf('DROP COLUMN "english_explanation"'))
    expect(versionCopy).toBeGreaterThan(-1)
    expect(versionCopy).toBeLessThan(up.indexOf('DROP COLUMN "version_english_explanation"'))
  })

  test('gives stored topics an English title and the active lifecycle', () => {
    expect(up).toContain('UPDATE "grammar_topics" SET "english_title" = "name"')
  })

  test('down copies the first explanation back before dropping the explanations', () => {
    const restore = down.indexOf('UPDATE "grammar_topics" SET "english_explanation"')
    expect(restore).toBeGreaterThan(-1)
    expect(restore).toBeLessThan(down.indexOf('DROP TABLE "grammar_topics_english_explanations"'))
  })

  test("down removes what the old enums can't hold before narrowing them", () => {
    const cleanup = down.indexOf(`DELETE FROM "import_runs_counts" WHERE "collection" = 'grammar-topics'`)
    expect(cleanup).toBeGreaterThan(-1)
    expect(cleanup).toBeLessThan(down.indexOf('DROP TYPE "public"."enum_import_runs_counts_collection"'))
  })
})

describe('issue 22 meanings migration', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find(
    (name) => name.endsWith('_issue_22_meanings.ts'),
  )
  const meaningsMigration = readFileSync(
    path.resolve(process.cwd(), 'migrations', file ?? 'missing'),
    'utf8',
  )
  const [up, down] = meaningsMigration.split('export async function down')

  test('adds the meanings, synonyms and top synonyms of words and their versions, keeping stored words', () => {
    for (const table of [
      'words_meanings',
      'words_meanings_english_terms',
      'words_meanings_usage_labels',
      'words_synonyms',
      'words_synonyms_usage_labels',
      'words_top_synonyms',
      'words_top_synonyms_usage_labels',
      '_words_v_version_meanings',
      '_words_v_version_synonyms',
      '_words_v_version_top_synonyms',
    ]) {
      expect(up).toContain(`CREATE TABLE "${table}"`)
    }
    expect(up).toContain('CREATE INDEX "words_meanings_meaning_id_idx"')
    expect(up).toContain('CREATE INDEX "words_synonyms_meaning_id_idx"')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back by dropping only the new tables', () => {
    expect(down).toContain('DROP TABLE "words_meanings" CASCADE')
    expect(down).toContain('DROP TABLE "words_synonyms" CASCADE')
    expect(down).not.toMatch(/DROP TABLE "words" CASCADE/)
  })
})

describe('issue 21 verb forms migration', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_21_verb_forms.ts'),
  )
  const verbMigration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = verbMigration.split('export async function down')

  test('adds the verb forms to words and their versions, keeping stored words', () => {
    for (const column of ['verb_present3sg', 'verb_praeteritum', 'verb_partizip2', 'verb_reflexive_share', 'verb_separable_prefix']) {
      expect(up).toContain(`ALTER TABLE "words" ADD COLUMN "${column}"`)
      expect(up).toContain(`ALTER TABLE "_words_v" ADD COLUMN "version_${column}"`)
    }
    for (const table of [
      'words_verb_conjugation',
      'words_verb_meaning_patterns',
      'words_verb_prepositions',
      'words_verb_auxiliaries',
      'words_verb_object_cases',
      '_words_v_version_verb_conjugation',
    ]) {
      expect(up).toContain(`CREATE TABLE "${table}"`)
    }
    // Search by any form (#29) matches the conjugation.
    expect(up).toContain('CREATE INDEX "words_verb_conjugation_form_idx"')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back every verb table and column', () => {
    expect(down).toContain('DROP TABLE "words_verb_conjugation"')
    expect(down).toContain('ALTER TABLE "words" DROP COLUMN "verb_partizip2"')
  })
})
