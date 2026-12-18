import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_profiles_lid_state" AS ENUM('baden-wuerttemberg', 'bayern', 'berlin', 'brandenburg', 'bremen', 'hamburg', 'hessen', 'mecklenburg-vorpommern', 'niedersachsen', 'nordrhein-westfalen', 'rheinland-pfalz', 'saarland', 'sachsen', 'sachsen-anhalt', 'schleswig-holstein', 'thueringen');
  CREATE TYPE "public"."enum_lid_questions_state" AS ENUM('baden-wuerttemberg', 'bayern', 'berlin', 'brandenburg', 'bremen', 'hamburg', 'hessen', 'mecklenburg-vorpommern', 'niedersachsen', 'nordrhein-westfalen', 'rheinland-pfalz', 'saarland', 'sachsen', 'sachsen-anhalt', 'schleswig-holstein', 'thueringen');
  CREATE TYPE "public"."enum_lid_questions_topic" AS ENUM('grundgesetz', 'staat', 'wahlen', 'recht', 'geschichte', 'europa', 'gesellschaft', 'bundesland');
  CREATE TYPE "public"."enum_lid_questions_answer" AS ENUM('a', 'b', 'c', 'd');
  CREATE TYPE "public"."enum_lid_questions_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_lid_questions_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__lid_questions_v_version_state" AS ENUM('baden-wuerttemberg', 'bayern', 'berlin', 'brandenburg', 'bremen', 'hamburg', 'hessen', 'mecklenburg-vorpommern', 'niedersachsen', 'nordrhein-westfalen', 'rheinland-pfalz', 'saarland', 'sachsen', 'sachsen-anhalt', 'schleswig-holstein', 'thueringen');
  CREATE TYPE "public"."enum__lid_questions_v_version_topic" AS ENUM('grundgesetz', 'staat', 'wahlen', 'recht', 'geschichte', 'europa', 'gesellschaft', 'bundesland');
  CREATE TYPE "public"."enum__lid_questions_v_version_answer" AS ENUM('a', 'b', 'c', 'd');
  CREATE TYPE "public"."enum__lid_questions_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__lid_questions_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_review_cards_card_type" ADD VALUE 'question';
  ALTER TYPE "public"."enum_exam_attempts_kind" ADD VALUE 'lid';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'lid-questions' BEFORE 'cefr-milestones';
  CREATE TABLE "lid_questions_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "lid_questions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"number" numeric,
  	"state" "enum_lid_questions_state",
  	"topic" "enum_lid_questions_topic",
  	"question" varchar,
  	"answer" "enum_lid_questions_answer",
  	"picture_file" varchar,
  	"picture_mime_type" varchar,
  	"picture_alt" varchar,
  	"picture_credit" varchar,
  	"explanation_german" varchar,
  	"explanation_english" varchar,
  	"lifecycle_status" "enum_lid_questions_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_lid_questions_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_lid_questions_v_version_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_lid_questions_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_number" numeric,
  	"version_state" "enum__lid_questions_v_version_state",
  	"version_topic" "enum__lid_questions_v_version_topic",
  	"version_question" varchar,
  	"version_answer" "enum__lid_questions_v_version_answer",
  	"version_picture_file" varchar,
  	"version_picture_mime_type" varchar,
  	"version_picture_alt" varchar,
  	"version_picture_credit" varchar,
  	"version_explanation_german" varchar,
  	"version_explanation_english" varchar,
  	"version_lifecycle_status" "enum__lid_questions_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__lid_questions_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_subject_check";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_subject_check";
  ALTER TABLE "review_cards" ADD COLUMN "question_id" integer;
  ALTER TABLE "review_cards" ADD COLUMN "known" boolean DEFAULT false;
  ALTER TABLE "review_logs" ADD COLUMN "question_id" integer;
  ALTER TABLE "exam_profiles" ADD COLUMN "lid_date" timestamp(3) with time zone;
  ALTER TABLE "exam_profiles" ADD COLUMN "lid_state" "enum_exam_profiles_lid_state";
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "lid_questions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "lid_questions_id" integer;
  ALTER TABLE "lid_questions_options" ADD CONSTRAINT "lid_questions_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."lid_questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_lid_questions_v_version_options" ADD CONSTRAINT "_lid_questions_v_version_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_lid_questions_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_lid_questions_v" ADD CONSTRAINT "_lid_questions_v_parent_id_lid_questions_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."lid_questions"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "lid_questions_options_order_idx" ON "lid_questions_options" USING btree ("_order");
  CREATE INDEX "lid_questions_options_parent_id_idx" ON "lid_questions_options" USING btree ("_parent_id");
  CREATE INDEX "lid_questions_state_idx" ON "lid_questions" USING btree ("state");
  CREATE INDEX "lid_questions_topic_idx" ON "lid_questions" USING btree ("topic");
  CREATE INDEX "lid_questions_lifecycle_status_idx" ON "lid_questions" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "lid_questions_import_key_idx" ON "lid_questions" USING btree ("import_key");
  CREATE INDEX "lid_questions_edited_idx" ON "lid_questions" USING btree ("edited");
  CREATE INDEX "lid_questions_open_import_conflict_idx" ON "lid_questions" USING btree ("open_import_conflict");
  CREATE INDEX "lid_questions_updated_at_idx" ON "lid_questions" USING btree ("updated_at");
  CREATE INDEX "lid_questions_created_at_idx" ON "lid_questions" USING btree ("created_at");
  CREATE INDEX "lid_questions__status_idx" ON "lid_questions" USING btree ("_status");
  CREATE INDEX "_lid_questions_v_version_options_order_idx" ON "_lid_questions_v_version_options" USING btree ("_order");
  CREATE INDEX "_lid_questions_v_version_options_parent_id_idx" ON "_lid_questions_v_version_options" USING btree ("_parent_id");
  CREATE INDEX "_lid_questions_v_parent_idx" ON "_lid_questions_v" USING btree ("parent_id");
  CREATE INDEX "_lid_questions_v_version_version_state_idx" ON "_lid_questions_v" USING btree ("version_state");
  CREATE INDEX "_lid_questions_v_version_version_topic_idx" ON "_lid_questions_v" USING btree ("version_topic");
  CREATE INDEX "_lid_questions_v_version_version_lifecycle_status_idx" ON "_lid_questions_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_lid_questions_v_version_version_import_key_idx" ON "_lid_questions_v" USING btree ("version_import_key");
  CREATE INDEX "_lid_questions_v_version_version_edited_idx" ON "_lid_questions_v" USING btree ("version_edited");
  CREATE INDEX "_lid_questions_v_version_version_open_import_conflict_idx" ON "_lid_questions_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_lid_questions_v_version_version_updated_at_idx" ON "_lid_questions_v" USING btree ("version_updated_at");
  CREATE INDEX "_lid_questions_v_version_version_created_at_idx" ON "_lid_questions_v" USING btree ("version_created_at");
  CREATE INDEX "_lid_questions_v_version_version__status_idx" ON "_lid_questions_v" USING btree ("version__status");
  CREATE INDEX "_lid_questions_v_created_at_idx" ON "_lid_questions_v" USING btree ("created_at");
  CREATE INDEX "_lid_questions_v_updated_at_idx" ON "_lid_questions_v" USING btree ("updated_at");
  CREATE INDEX "_lid_questions_v_latest_idx" ON "_lid_questions_v" USING btree ("latest");
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_question_id_lid_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."lid_questions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_question_id_lid_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."lid_questions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_lid_questions_fk" FOREIGN KEY ("lid_questions_id") REFERENCES "public"."lid_questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_lid_questions_fk" FOREIGN KEY ("lid_questions_id") REFERENCES "public"."lid_questions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "review_cards_question_idx" ON "review_cards" USING btree ("question_id");
  CREATE UNIQUE INDEX "review_cards_question_unique" ON "review_cards" USING btree ("learner_id","question_id") WHERE "review_cards"."question_id" IS NOT NULL;
  CREATE INDEX "review_logs_question_idx" ON "review_logs" USING btree ("question_id");
  CREATE INDEX "import_conflicts_rels_lid_questions_id_idx" ON "import_conflicts_rels" USING btree ("lid_questions_id");
  CREATE INDEX "payload_locked_documents_rels_lid_questions_id_idx" ON "payload_locked_documents_rels" USING btree ("lid_questions_id");
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_subject_check" CHECK (CASE "review_cards"."card_type"::text
            WHEN 'pattern' THEN num_nonnulls("review_cards"."pattern", "review_cards"."noun_id") = 2 AND num_nonnulls("review_cards"."word_id", "review_cards"."phrase_id", "review_cards"."mistake_source", "review_cards"."question_id") = 0
            WHEN 'phrase' THEN "review_cards"."phrase_id" IS NOT NULL AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."mistake_source", "review_cards"."question_id") = 0
            WHEN 'mistake' THEN num_nonnulls("review_cards"."mistake_source", "review_cards"."mistake_passage", "review_cards"."mistake_better") = 3
              AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id", "review_cards"."question_id") = 0
            WHEN 'question' THEN "review_cards"."question_id" IS NOT NULL AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id", "review_cards"."mistake_source") = 0
            ELSE "review_cards"."word_id" IS NOT NULL AND num_nonnulls("review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id", "review_cards"."mistake_source", "review_cards"."question_id") = 0 END);
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_subject_check" CHECK (num_nonnulls("review_logs"."word_id", "review_logs"."pattern", "review_logs"."phrase_id", "review_logs"."mistake", "review_logs"."question_id") = 1 AND ("review_logs"."pattern" IS NULL) = ("review_logs"."noun_id" IS NULL));`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  -- The rows of #152 go first, as the old types and checks would refuse them: question cards and their review log, the
  -- tests "Leben in Deutschland", the catalogue's import conflicts and its locks in the admin area. Pictures left in
  -- MEDIA_DIR/lid-pictures are not deleted: remove that folder by hand after going back.
  DELETE FROM "review_logs" WHERE "question_id" IS NOT NULL OR "card_id" IN (SELECT "id" FROM "review_cards" WHERE "card_type" = 'question');
  DELETE FROM "review_cards" WHERE "card_type" = 'question';
  DELETE FROM "exam_attempts" WHERE "kind" = 'lid';
  DELETE FROM "import_conflicts" WHERE "collection" = 'lid-questions';
  DELETE FROM "payload_locked_documents_rels" WHERE "lid_questions_id" IS NOT NULL;
  -- The site as it was knows no such entry of a day's plan.
  UPDATE "exam_profiles" SET "shown" = "shown" - 'lid', "ticked" = "ticked" - 'lid', "planned_from" = "planned_from" - 'lid';
  ALTER TABLE "lid_questions_options" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "lid_questions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_lid_questions_v_version_options" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_lid_questions_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "lid_questions_options" CASCADE;
  DROP TABLE "lid_questions" CASCADE;
  DROP TABLE "_lid_questions_v_version_options" CASCADE;
  DROP TABLE "_lid_questions_v" CASCADE;
  ALTER TABLE "review_cards" DROP CONSTRAINT "review_cards_subject_check";
  ALTER TABLE "review_logs" DROP CONSTRAINT "review_logs_subject_check";
  ALTER TABLE "review_cards" DROP CONSTRAINT IF EXISTS "review_cards_question_id_lid_questions_id_fk";
  
  ALTER TABLE "review_logs" DROP CONSTRAINT IF EXISTS "review_logs_question_id_lid_questions_id_fk";
  
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT IF EXISTS "import_conflicts_rels_lid_questions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_lid_questions_fk";
  
  -- Their conditions compare the card type, which can't change its type under them (as in the down of #94 and #147).
  DROP INDEX "review_cards_form_card_unique";
  DROP INDEX "review_cards_word_card_unique";
  DROP INDEX "review_cards_pair_unique";
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE text;
  DROP TYPE "public"."enum_review_cards_card_type";
  CREATE TYPE "public"."enum_review_cards_card_type" AS ENUM('meaning', 'gender-and-plural', 'principal-parts', 'collocation', 'present-forms', 'pattern', 'phrase', 'mistake');
  ALTER TABLE "review_cards" ALTER COLUMN "card_type" SET DATA TYPE "public"."enum_review_cards_card_type" USING "card_type"::"public"."enum_review_cards_card_type";
  CREATE UNIQUE INDEX "review_cards_word_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_pair_unique" ON "review_cards" USING btree ("learner_id","word_id","partner_id") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts');
  CREATE UNIQUE INDEX "review_cards_form_card_unique" ON "review_cards" USING btree ("learner_id","word_id","card_type") WHERE "review_cards"."card_type" NOT IN ('meaning', 'gender-and-plural', 'principal-parts', 'collocation');
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_exam_attempts_kind";
  CREATE TYPE "public"."enum_exam_attempts_kind" AS ENUM('speaking', 'paper', 'items');
  ALTER TABLE "exam_attempts" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_exam_attempts_kind" USING "kind"::"public"."enum_exam_attempts_kind";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'sources', 'exam-tasks', 'exam-forms', 'exam-phrases', 'exam-list-entries', 'cefr-milestones');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "review_cards_question_idx";
  DROP INDEX "review_cards_question_unique";
  DROP INDEX "review_logs_question_idx";
  DROP INDEX "import_conflicts_rels_lid_questions_id_idx";
  DROP INDEX "payload_locked_documents_rels_lid_questions_id_idx";
  ALTER TABLE "review_cards" DROP COLUMN "question_id";
  ALTER TABLE "review_cards" DROP COLUMN "known";
  ALTER TABLE "review_logs" DROP COLUMN "question_id";
  ALTER TABLE "exam_profiles" DROP COLUMN "lid_date";
  ALTER TABLE "exam_profiles" DROP COLUMN "lid_state";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "lid_questions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "lid_questions_id";
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_subject_check" CHECK (CASE "review_cards"."card_type"::text
            WHEN 'pattern' THEN num_nonnulls("review_cards"."pattern", "review_cards"."noun_id") = 2 AND num_nonnulls("review_cards"."word_id", "review_cards"."phrase_id", "review_cards"."mistake_source") = 0
            WHEN 'phrase' THEN "review_cards"."phrase_id" IS NOT NULL AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."mistake_source") = 0
            WHEN 'mistake' THEN num_nonnulls("review_cards"."mistake_source", "review_cards"."mistake_passage", "review_cards"."mistake_better") = 3
              AND num_nonnulls("review_cards"."word_id", "review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id") = 0
            ELSE "review_cards"."word_id" IS NOT NULL AND num_nonnulls("review_cards"."pattern", "review_cards"."noun_id", "review_cards"."phrase_id", "review_cards"."mistake_source") = 0 END);
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_subject_check" CHECK (num_nonnulls("review_logs"."word_id", "review_logs"."pattern", "review_logs"."phrase_id", "review_logs"."mistake") = 1 AND ("review_logs"."pattern" IS NULL) = ("review_logs"."noun_id" IS NULL));
  DROP TYPE "public"."enum_exam_profiles_lid_state";
  DROP TYPE "public"."enum_lid_questions_state";
  DROP TYPE "public"."enum_lid_questions_topic";
  DROP TYPE "public"."enum_lid_questions_answer";
  DROP TYPE "public"."enum_lid_questions_lifecycle_status";
  DROP TYPE "public"."enum_lid_questions_status";
  DROP TYPE "public"."enum__lid_questions_v_version_state";
  DROP TYPE "public"."enum__lid_questions_v_version_topic";
  DROP TYPE "public"."enum__lid_questions_v_version_answer";
  DROP TYPE "public"."enum__lid_questions_v_version_lifecycle_status";
  DROP TYPE "public"."enum__lid_questions_v_version_status";`)
}
