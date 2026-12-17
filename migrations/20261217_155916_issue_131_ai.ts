import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_ai_usage_purpose" AS ENUM('grading', 'handwriting', 'explanation', 'conversation');
  CREATE TYPE "public"."enum_ai_usage_outcome" AS ENUM('started', 'answered', 'refused', 'cut-off', 'timeout', 'busy', 'wrong-key', 'failed', 'invalid-answer');
  CREATE TABLE "ai_usage" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"day" varchar NOT NULL,
  	"purpose" "enum_ai_usage_purpose" NOT NULL,
  	"provider" varchar NOT NULL,
  	"model" varchar NOT NULL,
  	"input_tokens" numeric DEFAULT 0 NOT NULL,
  	"output_tokens" numeric DEFAULT 0 NOT NULL,
  	"cache_read_tokens" numeric DEFAULT 0 NOT NULL,
  	"cache_write_tokens" numeric DEFAULT 0 NOT NULL,
  	"cost_usd" numeric DEFAULT 0 NOT NULL,
  	"outcome" "enum_ai_usage_outcome" NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "ai_consents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"provider" varchar NOT NULL,
  	"given_at" timestamp(3) with time zone NOT NULL,
  	"withdrawn_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "ai_spending" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"month" varchar NOT NULL,
  	"cost_usd" numeric NOT NULL,
  	"reserved_until" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ai_usage_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ai_consents_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ai_spending_id" integer;
  ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "ai_consents" ADD CONSTRAINT "ai_consents_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "ai_usage_learner_idx" ON "ai_usage" USING btree ("learner_id");
  CREATE INDEX "ai_usage_updated_at_idx" ON "ai_usage" USING btree ("updated_at");
  CREATE INDEX "ai_usage_created_at_idx" ON "ai_usage" USING btree ("created_at");
  CREATE INDEX "learner_day_1_idx" ON "ai_usage" USING btree ("learner_id","day");
  CREATE INDEX "ai_consents_learner_idx" ON "ai_consents" USING btree ("learner_id");
  CREATE INDEX "ai_consents_updated_at_idx" ON "ai_consents" USING btree ("updated_at");
  CREATE INDEX "ai_consents_created_at_idx" ON "ai_consents" USING btree ("created_at");
  CREATE INDEX "ai_spending_month_idx" ON "ai_spending" USING btree ("month");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_usage_fk" FOREIGN KEY ("ai_usage_id") REFERENCES "public"."ai_usage"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_consents_fk" FOREIGN KEY ("ai_consents_id") REFERENCES "public"."ai_consents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_spending_fk" FOREIGN KEY ("ai_spending_id") REFERENCES "public"."ai_spending"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_ai_usage_id_idx" ON "payload_locked_documents_rels" USING btree ("ai_usage_id");
  CREATE INDEX "payload_locked_documents_rels_ai_consents_id_idx" ON "payload_locked_documents_rels" USING btree ("ai_consents_id");
  CREATE INDEX "payload_locked_documents_rels_ai_spending_id_idx" ON "payload_locked_documents_rels" USING btree ("ai_spending_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "ai_usage" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ai_consents" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ai_spending" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_usage_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_consents_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_spending_fk";
  
  DROP INDEX "payload_locked_documents_rels_ai_usage_id_idx";
  DROP INDEX "payload_locked_documents_rels_ai_consents_id_idx";
  DROP INDEX "payload_locked_documents_rels_ai_spending_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ai_usage_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ai_consents_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ai_spending_id";
  DROP TABLE "ai_usage";
  DROP TABLE "ai_consents";
  DROP TABLE "ai_spending";
  DROP TYPE "public"."enum_ai_usage_purpose";
  DROP TYPE "public"."enum_ai_usage_outcome";`)
}
