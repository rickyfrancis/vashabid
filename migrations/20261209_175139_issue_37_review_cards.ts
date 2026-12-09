import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_review_cards_card_type" AS ENUM('meaning', 'gender-and-plural', 'principal-parts');
  CREATE TYPE "public"."enum_review_cards_state" AS ENUM('new', 'learning', 'review', 'relearning');
  CREATE TYPE "public"."enum_review_logs_rating" AS ENUM('again', 'hard', 'good', 'easy');
  CREATE TYPE "public"."enum_review_logs_before_state" AS ENUM('new', 'learning', 'review', 'relearning');
  CREATE TYPE "public"."enum_review_logs_after_state" AS ENUM('new', 'learning', 'review', 'relearning');
  CREATE TABLE "review_cards" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"word_id" integer NOT NULL,
  	"card_type" "enum_review_cards_card_type" NOT NULL,
  	"due" timestamp(3) with time zone NOT NULL,
  	"state" "enum_review_cards_state" NOT NULL,
  	"last_review" timestamp(3) with time zone,
  	"stability" numeric NOT NULL,
  	"difficulty" numeric NOT NULL,
  	"elapsed_days" numeric NOT NULL,
  	"scheduled_days" numeric NOT NULL,
  	"reps" numeric NOT NULL,
  	"lapses" numeric NOT NULL,
  	"learning_step" numeric NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "review_logs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"card_id" integer NOT NULL,
  	"word_id" integer NOT NULL,
  	"rating" "enum_review_logs_rating" NOT NULL,
  	"reviewed_at" timestamp(3) with time zone NOT NULL,
  	"review_number" numeric NOT NULL,
  	"before_due" timestamp(3) with time zone NOT NULL,
  	"before_state" "enum_review_logs_before_state" NOT NULL,
  	"before_last_review" timestamp(3) with time zone,
  	"before_stability" numeric NOT NULL,
  	"before_difficulty" numeric NOT NULL,
  	"before_elapsed_days" numeric NOT NULL,
  	"before_scheduled_days" numeric NOT NULL,
  	"before_reps" numeric NOT NULL,
  	"before_lapses" numeric NOT NULL,
  	"before_learning_step" numeric NOT NULL,
  	"after_due" timestamp(3) with time zone NOT NULL,
  	"after_state" "enum_review_logs_after_state" NOT NULL,
  	"after_last_review" timestamp(3) with time zone,
  	"after_stability" numeric NOT NULL,
  	"after_difficulty" numeric NOT NULL,
  	"after_elapsed_days" numeric NOT NULL,
  	"after_scheduled_days" numeric NOT NULL,
  	"after_reps" numeric NOT NULL,
  	"after_lapses" numeric NOT NULL,
  	"after_learning_step" numeric NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "review_cards_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "review_logs_id" integer;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_card_id_review_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."review_cards"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "review_cards_learner_idx" ON "review_cards" USING btree ("learner_id");
  CREATE INDEX "review_cards_word_idx" ON "review_cards" USING btree ("word_id");
  CREATE INDEX "review_cards_due_idx" ON "review_cards" USING btree ("due");
  CREATE INDEX "review_cards_updated_at_idx" ON "review_cards" USING btree ("updated_at");
  CREATE INDEX "review_cards_created_at_idx" ON "review_cards" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_word_cardType_idx" ON "review_cards" USING btree ("learner_id","word_id","card_type");
  CREATE INDEX "review_logs_learner_idx" ON "review_logs" USING btree ("learner_id");
  CREATE INDEX "review_logs_card_idx" ON "review_logs" USING btree ("card_id");
  CREATE INDEX "review_logs_word_idx" ON "review_logs" USING btree ("word_id");
  CREATE INDEX "review_logs_reviewed_at_idx" ON "review_logs" USING btree ("reviewed_at");
  CREATE INDEX "review_logs_updated_at_idx" ON "review_logs" USING btree ("updated_at");
  CREATE INDEX "review_logs_created_at_idx" ON "review_logs" USING btree ("created_at");
  CREATE UNIQUE INDEX "card_reviewNumber_idx" ON "review_logs" USING btree ("card_id","review_number");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_cards_fk" FOREIGN KEY ("review_cards_id") REFERENCES "public"."review_cards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_logs_fk" FOREIGN KEY ("review_logs_id") REFERENCES "public"."review_logs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_review_cards_id_idx" ON "payload_locked_documents_rels" USING btree ("review_cards_id");
  CREATE INDEX "payload_locked_documents_rels_review_logs_id_idx" ON "payload_locked_documents_rels" USING btree ("review_logs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // The links from locked documents go first: DROP TABLE … CASCADE would
  // remove their constraints, and dropping them afterwards would fail (#27).
  // The log goes before the cards it points at.
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_review_cards_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_review_logs_fk";
  DROP INDEX "payload_locked_documents_rels_review_cards_id_idx";
  DROP INDEX "payload_locked_documents_rels_review_logs_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "review_cards_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "review_logs_id";
  ALTER TABLE "review_logs" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "review_cards" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "review_logs" CASCADE;
  DROP TABLE "review_cards" CASCADE;
  DROP TYPE "public"."enum_review_cards_card_type";
  DROP TYPE "public"."enum_review_cards_state";
  DROP TYPE "public"."enum_review_logs_rating";
  DROP TYPE "public"."enum_review_logs_before_state";
  DROP TYPE "public"."enum_review_logs_after_state";`)
}
