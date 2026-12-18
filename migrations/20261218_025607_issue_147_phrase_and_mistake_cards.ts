import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_learner_profiles_phrase_purposes_off" AS ENUM('open-letter', 'close-letter', 'complain', 'apologise', 'ask-information', 'ask-back', 'appointment', 'suggest', 'agree', 'disagree', 'refuse', 'give-reason', 'describe-photo');
  CREATE TYPE "public"."enum_exam_phrases_purpose" AS ENUM('open-letter', 'close-letter', 'complain', 'apologise', 'ask-information', 'ask-back', 'appointment', 'suggest', 'agree', 'disagree', 'refuse', 'give-reason', 'describe-photo');
  CREATE TYPE "public"."enum_exam_phrases_register" AS ENUM('formal', 'informal', 'both');
  CREATE TYPE "public"."enum_exam_phrases_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_exam_phrases_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__exam_phrases_v_version_purpose" AS ENUM('open-letter', 'close-letter', 'complain', 'apologise', 'ask-information', 'ask-back', 'appointment', 'suggest', 'agree', 'disagree', 'refuse', 'give-reason', 'describe-photo');
  CREATE TYPE "public"."enum__exam_phrases_v_version_register" AS ENUM('formal', 'informal', 'both');
  CREATE TYPE "public"."enum__exam_phrases_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__exam_phrases_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_review_cards_card_type" ADD VALUE 'phrase';
  ALTER TYPE "public"."enum_review_cards_card_type" ADD VALUE 'mistake';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'exam-phrases' BEFORE 'exam-list-entries';
  CREATE TABLE "learner_profiles_phrase_purposes_off" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_learner_profiles_phrase_purposes_off",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "exam_phrases" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"purpose" "enum_exam_phrases_purpose",
  	"register" "enum_exam_phrases_register",
  	"german" varchar,
  	"english" varchar,
  	"example" varchar,
  	"lifecycle_status" "enum_exam_phrases_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_exam_phrases_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_exam_phrases_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_purpose" "enum__exam_phrases_v_version_purpose",
  	"version_register" "enum__exam_phrases_v_version_register",
  	"version_german" varchar,
  	"version_english" varchar,
  	"version_example" varchar,
  	"version_lifecycle_status" "enum__exam_phrases_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__exam_phrases_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_word_or_pattern_check";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_word_or_pattern_check";
  ALTER TABLE "learner_profiles" ADD COLUMN "daily_new_phrase_card_limit" numeric DEFAULT 5;
  ALTER TABLE "review_cards" ADD COLUMN "phrase_id" integer;
  ALTER TABLE "review_cards" ADD COLUMN "mistake_source" varchar;
  ALTER TABLE "review_cards" ADD COLUMN "mistake_passage" varchar;
  ALTER TABLE "review_cards" ADD COLUMN "mistake_better" varchar;
  ALTER TABLE "review_cards" ADD COLUMN "mistake_why_english" varchar;
  ALTER TABLE "review_cards" ADD COLUMN "mistake_why_german" varchar;
  ALTER TABLE "review_cards" ADD COLUMN "mistake_topic_id" integer;
  ALTER TABLE "review_logs" ADD COLUMN "phrase_id" integer;
  ALTER TABLE "review_logs" ADD COLUMN "mistake" varchar;
  ALTER TABLE "exam_submissions" ADD COLUMN "correction_topics" jsonb;
  ALTER TABLE "exam_tasks_items" ADD COLUMN "grammar_topic" varchar;
  ALTER TABLE "_exam_tasks_v_version_items" ADD COLUMN "grammar_topic" varchar;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "exam_phrases_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_phrases_id" integer;
  ALTER TABLE "learner_profiles_phrase_purposes_off" ADD CONSTRAINT "learner_profiles_phrase_purposes_off_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_phrases_v" ADD CONSTRAINT "_exam_phrases_v_parent_id_exam_phrases_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_phrases"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "learner_profiles_phrase_purposes_off_order_idx" ON "learner_profiles_phrase_purposes_off" USING btree ("order");
  CREATE INDEX "learner_profiles_phrase_purposes_off_parent_idx" ON "learner_profiles_phrase_purposes_off" USING btree ("parent_id");
  CREATE INDEX "exam_phrases_purpose_idx" ON "exam_phrases" USING btree ("purpose");
  CREATE INDEX "exam_phrases_lifecycle_status_idx" ON "exam_phrases" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "exam_phrases_import_key_idx" ON "exam_phrases" USING btree ("import_key");
  CREATE INDEX "exam_phrases_edited_idx" ON "exam_phrases" USING btree ("edited");
  CREATE INDEX "exam_phrases_open_import_conflict_idx" ON "exam_phrases" USING btree ("open_import_conflict");
  CREATE INDEX "exam_phrases_updated_at_idx" ON "exam_phrases" USING btree ("updated_at");
  CREATE INDEX "exam_phrases_created_at_idx" ON "exam_phrases" USING btree ("created_at");
  CREATE INDEX "exam_phrases__status_idx" ON "exam_phrases" USING btree ("_status");
  CREATE INDEX "_exam_phrases_v_parent_idx" ON "_exam_phrases_v" USING btree ("parent_id");
  CREATE INDEX "_exam_phrases_v_version_version_purpose_idx" ON "_exam_phrases_v" USING btree ("version_purpose");
  CREATE INDEX "_exam_phrases_v_version_version_lifecycle_status_idx" ON "_exam_phrases_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_exam_phrases_v_version_version_import_key_idx" ON "_exam_phrases_v" USING btree ("version_import_key");
  CREATE INDEX "_exam_phrases_v_version_version_edited_idx" ON "_exam_phrases_v" USING btree ("version_edited");
  CREATE INDEX "_exam_phrases_v_version_version_open_import_conflict_idx" ON "_exam_phrases_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_exam_phrases_v_version_version_updated_at_idx" ON "_exam_phrases_v" USING btree ("version_updated_at");
  CREATE INDEX "_exam_phrases_v_version_version_created_at_idx" ON "_exam_phrases_v" USING btree ("version_created_at");
  CREATE INDEX "_exam_phrases_v_version_version__status_idx" ON "_exam_phrases_v" USING btree ("version__status");
  CREATE INDEX "_exam_phrases_v_created_at_idx" ON "_exam_phrases_v" USING btree ("created_at");
  CREATE INDEX "_exam_phrases_v_updated_at_idx" ON "_exam_phrases_v" USING btree ("updated_at");
  CREATE INDEX "_exam_phrases_v_latest_idx" ON "_exam_phrases_v" USING btree ("latest");
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_phrase_id_exam_phrases_id_fk" FOREIGN KEY ("phrase_id") REFERENCES "public"."exam_phrases"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_mistake_topic_id_grammar_topics_id_fk" FOREIGN KEY ("mistake_topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_phrase_id_exam_phrases_id_fk" FOREIGN KEY ("phrase_id") REFERENCES "public"."exam_phrases"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_exam_phrases_fk" FOREIGN KEY ("exam_phrases_id") REFERENCES "public"."exam_phrases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_phrases_fk" FOREIGN KEY ("exam_phrases_id") REFERENCES "public"."exam_phrases"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "review_cards_phrase_idx" ON "review_cards" USING btree ("phrase_id");
  CREATE INDEX "review_cards_mistake_mistake_topic_idx" ON "review_cards" USING btree ("mistake_topic_id");
  CREATE UNIQUE INDEX "review_cards_phrase_unique" ON "review_cards" USING btree ("learner_id","phrase_id") WHERE "review_cards"."phrase_id" IS NOT NULL;
  CREATE UNIQUE INDEX "review_cards_mistake_unique" ON "review_cards" USING btree ("learner_id","mistake_source") WHERE "review_cards"."mistake_source" IS NOT NULL;
  CREATE INDEX "review_logs_phrase_idx" ON "review_logs" USING btree ("phrase_id");
  CREATE INDEX "import_conflicts_rels_exam_phrases_id_idx" ON "import_conflicts_rels" USING btree ("exam_phrases_id");
  CREATE INDEX "payload_locked_documents_rels_exam_phrases_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_phrases_id");
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_subject_check" CHECK (CASE "review_cards"."card_type"::text
            WHEN 'pattern' THEN num_nonnulls("review_cards"."pattern", "review_cards"."noun_id") = 2 AND num_nonnulls("review_cards"."word_id", "review_cards"."phrase_id", "review_cards"."mistake_source") = 0
            WHEN 'phrase' THEN "review_cards"."phrase_id" IS NOT NULL AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."mistake_source") = 0
            WHEN 'mistake' THEN num_nonnulls("review_cards"."mistake_source", "review_cards"."mistake_passage", "review_cards"."mistake_better") = 3
              AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id") = 0
            ELSE "review_cards"."word_id" IS NOT NULL AND num_nonnulls("review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id", "review_cards"."mistake_source") = 0 END);
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_subject_check" CHECK (num_nonnulls("review_logs"."word_id", "review_logs"."pattern", "review_logs"."phrase_id", "review_logs"."mistake") = 1 AND ("review_logs"."pattern" IS NULL) = ("review_logs"."noun_id" IS NULL));`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  -- Phrase and mistake cards, their logs and the conflicts and locks of exam phrases can't be kept without what this
  -- migration adds, and the checks and card types the down restores would refuse them.
  DELETE FROM "review_logs" WHERE "phrase_id" IS NOT NULL OR "mistake" IS NOT NULL
    OR "card_id" IN (SELECT "id" FROM "review_cards" WHERE "card_type" IN ('phrase', 'mistake'));
  DELETE FROM "review_cards" WHERE "card_type" IN ('phrase', 'mistake');
  DELETE FROM "import_conflicts" WHERE "collection" = 'exam-phrases';
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_phrases_id" IS NOT NULL;
   ALTER TABLE "learner_profiles_phrase_purposes_off" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_phrases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_exam_phrases_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "learner_profiles_phrase_purposes_off" CASCADE;
  DROP TABLE "exam_phrases" CASCADE;
  DROP TABLE "_exam_phrases_v" CASCADE;
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_subject_check";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_subject_check";
  ALTER TABLE "review_cards" DROP CONSTRAINT IF EXISTS "review_cards_phrase_id_exam_phrases_id_fk";
  
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_mistake_topic_id_grammar_topics_id_fk";
  
  ALTER TABLE "review_logs" DROP CONSTRAINT IF EXISTS "review_logs_phrase_id_exam_phrases_id_fk";
  
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT IF EXISTS "import_conflicts_rels_exam_phrases_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_exam_phrases_fk";
  
  -- Their conditions compare the card type, which can't change its type under them (as in the down of #94).
  DROP INDEX "review_cards_form_card_unique";
  DROP INDEX "review_cards_word_card_unique";
  DROP INDEX "review_cards_pair_unique";
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_review_cards_card_type";
  CREATE TYPE "public"."enum_review_cards_card_type" AS ENUM('meaning', 'gender-and-plural', 'principal-parts', 'collocation', 'present-forms', 'pattern');
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE "public"."enum_review_cards_card_type" USING "card_type"::"public"."enum_review_cards_card_type";
  CREATE UNIQUE INDEX "review_cards_word_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_pair_unique" ON "review_cards" USING btree ("learner_id","word_id","partner_id") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_form_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts', 'collocation');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'sources', 'exam-tasks', 'exam-forms', 'exam-list-entries', 'cefr-milestones');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "review_cards_phrase_idx";
  DROP INDEX "review_cards_mistake_mistake_topic_idx";
  DROP INDEX "review_cards_phrase_unique";
  DROP INDEX "review_cards_mistake_unique";
  DROP INDEX "review_logs_phrase_idx";
  DROP INDEX "import_conflicts_rels_exam_phrases_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_phrases_id_idx";
  ALTER TABLE "learner_profiles" DROP COLUMN "daily_new_phrase_card_limit";
  ALTER TABLE "review_cards" DROP COLUMN "phrase_id";
  ALTER TABLE "review_cards" DROP COLUMN "mistake_source";
  ALTER TABLE "review_cards" DROP COLUMN "mistake_passage";
  ALTER TABLE "review_cards" DROP COLUMN "mistake_better";
  ALTER TABLE "review_cards" DROP COLUMN "mistake_why_english";
  ALTER TABLE "review_cards" DROP COLUMN "mistake_why_german";
  ALTER TABLE "review_cards" DROP COLUMN "mistake_topic_id";
  ALTER TABLE "review_logs" DROP COLUMN "phrase_id";
  ALTER TABLE "review_logs" DROP COLUMN "mistake";
  ALTER TABLE "exam_submissions" DROP COLUMN "correction_topics";
  ALTER TABLE "exam_tasks_items" DROP COLUMN "grammar_topic";
  ALTER TABLE "_exam_tasks_v_version_items" DROP COLUMN "grammar_topic";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "exam_phrases_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_phrases_id";
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_word_or_pattern_check" CHECK (CASE WHEN "review_cards"."card_type"::text = 'pattern' THEN "review_cards"."word_id" IS NULL AND "review_cards"."pattern" IS NOT NULL AND "review_cards"."noun_id" IS NOT NULL ELSE "review_cards"."word_id" IS NOT NULL AND "review_cards"."pattern" IS NULL AND "review_cards"."noun_id" IS NULL END);
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_word_or_pattern_check" CHECK (CASE WHEN "review_logs"."pattern" IS NULL THEN "review_logs"."word_id" IS NOT NULL AND "review_logs"."noun_id" IS NULL ELSE "review_logs"."word_id" IS NULL AND "review_logs"."noun_id" IS NOT NULL END);
  DROP TYPE "public"."enum_learner_profiles_phrase_purposes_off";
  DROP TYPE "public"."enum_exam_phrases_purpose";
  DROP TYPE "public"."enum_exam_phrases_register";
  DROP TYPE "public"."enum_exam_phrases_lifecycle_status";
  DROP TYPE "public"."enum_exam_phrases_status";
  DROP TYPE "public"."enum__exam_phrases_v_version_purpose";
  DROP TYPE "public"."enum__exam_phrases_v_version_register";
  DROP TYPE "public"."enum__exam_phrases_v_version_lifecycle_status";
  DROP TYPE "public"."enum__exam_phrases_v_version_status";`)
}
