import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_exam_list_entries_topics" AS ENUM('aemter', 'arbeit', 'arbeitssuche', 'ausbildung', 'banken', 'einkaufen', 'freizeit', 'gesundheit', 'kinder', 'medien', 'mobilitaet', 'person', 'unterricht', 'wohnen');
  CREATE TYPE "public"."enum_exam_list_entries_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum_exam_list_entries_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_exam_list_entries_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__exam_list_entries_v_version_topics" AS ENUM('aemter', 'arbeit', 'arbeitssuche', 'ausbildung', 'banken', 'einkaufen', 'freizeit', 'gesundheit', 'kinder', 'medien', 'mobilitaet', 'person', 'unterricht', 'wohnen');
  CREATE TYPE "public"."enum__exam_list_entries_v_version_word_type" AS ENUM('noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'interjection', 'pronoun', 'numeral', 'article-determiner', 'preposition-contraction', 'particle');
  CREATE TYPE "public"."enum__exam_list_entries_v_version_lifecycle_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum__exam_list_entries_v_version_status" AS ENUM('draft', 'published');
  ALTER TYPE "public"."enum_vocabulary_added_how" ADD VALUE 'exam-path';
  ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'exam-list-entries' BEFORE 'cefr-milestones';
  CREATE TABLE "exam_list_entries_topics" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_exam_list_entries_topics",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "exam_list_entries" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"lemma" varchar,
  	"word_type" "enum_exam_list_entries_word_type",
  	"settled_by" varchar,
  	"word_id" integer,
  	"lifecycle_status" "enum_exam_list_entries_lifecycle_status" DEFAULT 'active',
  	"import_key" varchar,
  	"import_fingerprint" varchar,
  	"import_fingerprint_fields" jsonb,
  	"edited" boolean DEFAULT false,
  	"open_import_conflict" boolean DEFAULT false,
  	"archived_by_import" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_exam_list_entries_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_exam_list_entries_v_version_topics" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__exam_list_entries_v_version_topics",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_exam_list_entries_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_lemma" varchar,
  	"version_word_type" "enum__exam_list_entries_v_version_word_type",
  	"version_settled_by" varchar,
  	"version_word_id" integer,
  	"version_lifecycle_status" "enum__exam_list_entries_v_version_lifecycle_status" DEFAULT 'active',
  	"version_import_key" varchar,
  	"version_import_fingerprint" varchar,
  	"version_import_fingerprint_fields" jsonb,
  	"version_edited" boolean DEFAULT false,
  	"version_open_import_conflict" boolean DEFAULT false,
  	"version_archived_by_import" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__exam_list_entries_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "exam_profiles" ADD COLUMN "exam_path" boolean DEFAULT false;
  ALTER TABLE "import_conflicts_rels" ADD COLUMN "exam_list_entries_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "exam_list_entries_id" integer;
  ALTER TABLE "exam_list_entries_topics" ADD CONSTRAINT "exam_list_entries_topics_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_list_entries"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "exam_list_entries" ADD CONSTRAINT "exam_list_entries_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_exam_list_entries_v_version_topics" ADD CONSTRAINT "_exam_list_entries_v_version_topics_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_exam_list_entries_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_exam_list_entries_v" ADD CONSTRAINT "_exam_list_entries_v_parent_id_exam_list_entries_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."exam_list_entries"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_exam_list_entries_v" ADD CONSTRAINT "_exam_list_entries_v_version_word_id_words_id_fk" FOREIGN KEY ("version_word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "exam_list_entries_topics_order_idx" ON "exam_list_entries_topics" USING btree ("order");
  CREATE INDEX "exam_list_entries_topics_parent_idx" ON "exam_list_entries_topics" USING btree ("parent_id");
  CREATE INDEX "exam_list_entries_lemma_idx" ON "exam_list_entries" USING btree ("lemma");
  CREATE INDEX "exam_list_entries_word_idx" ON "exam_list_entries" USING btree ("word_id");
  CREATE INDEX "exam_list_entries_lifecycle_status_idx" ON "exam_list_entries" USING btree ("lifecycle_status");
  CREATE UNIQUE INDEX "exam_list_entries_import_key_idx" ON "exam_list_entries" USING btree ("import_key");
  CREATE INDEX "exam_list_entries_edited_idx" ON "exam_list_entries" USING btree ("edited");
  CREATE INDEX "exam_list_entries_open_import_conflict_idx" ON "exam_list_entries" USING btree ("open_import_conflict");
  CREATE INDEX "exam_list_entries_updated_at_idx" ON "exam_list_entries" USING btree ("updated_at");
  CREATE INDEX "exam_list_entries_created_at_idx" ON "exam_list_entries" USING btree ("created_at");
  CREATE INDEX "exam_list_entries__status_idx" ON "exam_list_entries" USING btree ("_status");
  CREATE INDEX "_exam_list_entries_v_version_topics_order_idx" ON "_exam_list_entries_v_version_topics" USING btree ("order");
  CREATE INDEX "_exam_list_entries_v_version_topics_parent_idx" ON "_exam_list_entries_v_version_topics" USING btree ("parent_id");
  CREATE INDEX "_exam_list_entries_v_parent_idx" ON "_exam_list_entries_v" USING btree ("parent_id");
  CREATE INDEX "_exam_list_entries_v_version_version_lemma_idx" ON "_exam_list_entries_v" USING btree ("version_lemma");
  CREATE INDEX "_exam_list_entries_v_version_version_word_idx" ON "_exam_list_entries_v" USING btree ("version_word_id");
  CREATE INDEX "_exam_list_entries_v_version_version_lifecycle_status_idx" ON "_exam_list_entries_v" USING btree ("version_lifecycle_status");
  CREATE INDEX "_exam_list_entries_v_version_version_import_key_idx" ON "_exam_list_entries_v" USING btree ("version_import_key");
  CREATE INDEX "_exam_list_entries_v_version_version_edited_idx" ON "_exam_list_entries_v" USING btree ("version_edited");
  CREATE INDEX "_exam_list_entries_v_version_version_open_import_conflic_idx" ON "_exam_list_entries_v" USING btree ("version_open_import_conflict");
  CREATE INDEX "_exam_list_entries_v_version_version_updated_at_idx" ON "_exam_list_entries_v" USING btree ("version_updated_at");
  CREATE INDEX "_exam_list_entries_v_version_version_created_at_idx" ON "_exam_list_entries_v" USING btree ("version_created_at");
  CREATE INDEX "_exam_list_entries_v_version_version__status_idx" ON "_exam_list_entries_v" USING btree ("version__status");
  CREATE INDEX "_exam_list_entries_v_created_at_idx" ON "_exam_list_entries_v" USING btree ("created_at");
  CREATE INDEX "_exam_list_entries_v_updated_at_idx" ON "_exam_list_entries_v" USING btree ("updated_at");
  CREATE INDEX "_exam_list_entries_v_latest_idx" ON "_exam_list_entries_v" USING btree ("latest");
  ALTER TABLE "import_conflicts_rels" ADD CONSTRAINT "import_conflicts_rels_exam_list_entries_fk" FOREIGN KEY ("exam_list_entries_id") REFERENCES "public"."exam_list_entries"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_exam_list_entries_fk" FOREIGN KEY ("exam_list_entries_id") REFERENCES "public"."exam_list_entries"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_conflicts_rels_exam_list_entries_id_idx" ON "import_conflicts_rels" USING btree ("exam_list_entries_id");
  CREATE INDEX "payload_locked_documents_rels_exam_list_entries_id_idx" ON "payload_locked_documents_rels" USING btree ("exam_list_entries_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "import_conflicts" WHERE "collection" = 'exam-list-entries';
  DELETE FROM "payload_locked_documents_rels" WHERE "exam_list_entries_id" IS NOT NULL;
  UPDATE "vocabulary" SET "added_how" = 'batch-path' WHERE "added_how" = 'exam-path';
  ALTER TABLE "import_conflicts_rels" DROP CONSTRAINT "import_conflicts_rels_exam_list_entries_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_exam_list_entries_fk";
  ALTER TABLE "exam_list_entries_topics" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "exam_list_entries" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_exam_list_entries_v_version_topics" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_exam_list_entries_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "exam_list_entries_topics" CASCADE;
  DROP TABLE "exam_list_entries" CASCADE;
  DROP TABLE "_exam_list_entries_v_version_topics" CASCADE;
  DROP TABLE "_exam_list_entries_v" CASCADE;
  ALTER TABLE "vocabulary" ALTER COLUMN "added_how" SET DATA TYPE text;
  DROP TYPE "public"."enum_vocabulary_added_how";
  CREATE TYPE "public"."enum_vocabulary_added_how" AS ENUM('batch-path', 'added-from-page', 'starting-batch');
  ALTER TABLE "vocabulary" ALTER COLUMN "added_how" SET DATA TYPE "public"."enum_vocabulary_added_how" USING "added_how"::"public"."enum_vocabulary_added_how";
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text;
  DROP TYPE "public"."enum_import_conflicts_collection";
  CREATE TYPE "public"."enum_import_conflicts_collection" AS ENUM('gender-rules', 'topic-tags', 'words', 'batches', 'grammar-topics', 'grammar-exercises', 'grammar-mistakes', 'learner-errors', 'false-friends', 'examples', 'reading-pool', 'graded-input-links', 'phrases', 'sources', 'exam-tasks', 'exam-forms', 'cefr-milestones');
  ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE "public"."enum_import_conflicts_collection" USING "collection"::"public"."enum_import_conflicts_collection";
  DROP INDEX "import_conflicts_rels_exam_list_entries_id_idx";
  DROP INDEX "payload_locked_documents_rels_exam_list_entries_id_idx";
  ALTER TABLE "exam_profiles" DROP COLUMN "exam_path";
  ALTER TABLE "import_conflicts_rels" DROP COLUMN "exam_list_entries_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "exam_list_entries_id";
  DROP TYPE "public"."enum_exam_list_entries_topics";
  DROP TYPE "public"."enum_exam_list_entries_word_type";
  DROP TYPE "public"."enum_exam_list_entries_lifecycle_status";
  DROP TYPE "public"."enum_exam_list_entries_status";
  DROP TYPE "public"."enum__exam_list_entries_v_version_topics";
  DROP TYPE "public"."enum__exam_list_entries_v_version_word_type";
  DROP TYPE "public"."enum__exam_list_entries_v_version_lifecycle_status";
  DROP TYPE "public"."enum__exam_list_entries_v_version_status";`)
}
