import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_account_links_kind" AS ENUM('reset-password', 'confirm-address');
  CREATE TABLE "account_links" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer NOT NULL,
  	"kind" "enum_account_links_kind" NOT NULL,
  	"token_hash" varchar NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "email_counts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"day" varchar NOT NULL,
  	"sent" numeric DEFAULT 0 NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "users" ADD COLUMN "address_confirmed" boolean DEFAULT false;
  ALTER TABLE "users" ADD COLUMN "password_reset_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "account_links_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "email_counts_id" integer;
  ALTER TABLE "account_links" ADD CONSTRAINT "account_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "account_links_user_idx" ON "account_links" USING btree ("user_id");
  CREATE UNIQUE INDEX "account_links_token_hash_idx" ON "account_links" USING btree ("token_hash");
  CREATE INDEX "account_links_updated_at_idx" ON "account_links" USING btree ("updated_at");
  CREATE INDEX "account_links_created_at_idx" ON "account_links" USING btree ("created_at");
  CREATE UNIQUE INDEX "user_kind_idx" ON "account_links" USING btree ("user_id","kind");
  CREATE UNIQUE INDEX "email_counts_day_idx" ON "email_counts" USING btree ("day");
  CREATE INDEX "email_counts_updated_at_idx" ON "email_counts" USING btree ("updated_at");
  CREATE INDEX "email_counts_created_at_idx" ON "email_counts" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_account_links_fk" FOREIGN KEY ("account_links_id") REFERENCES "public"."account_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_email_counts_fk" FOREIGN KEY ("email_counts_id") REFERENCES "public"."email_counts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_account_links_id_idx" ON "payload_locked_documents_rels" USING btree ("account_links_id");
  CREATE INDEX "payload_locked_documents_rels_email_counts_id_idx" ON "payload_locked_documents_rels" USING btree ("email_counts_id");`)

  // Editors and admins were made by an admin, who knew the address. Learners confirm theirs themselves.
  await db.execute(sql`UPDATE "users" SET "address_confirmed" = true WHERE "role" IN ('editor', 'admin')`)
  // Payload kept the tokens of its own reset links as they are. Nothing takes them any more.
  await db.execute(sql`
    UPDATE "users" SET "reset_password_token" = NULL, "reset_password_expiration" = NULL
    WHERE "reset_password_token" IS NOT NULL OR "reset_password_expiration" IS NOT NULL`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "account_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "email_counts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_account_links_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_email_counts_fk";
  
  DROP INDEX "payload_locked_documents_rels_account_links_id_idx";
  DROP INDEX "payload_locked_documents_rels_email_counts_id_idx";
  ALTER TABLE "users" DROP COLUMN "address_confirmed";
  ALTER TABLE "users" DROP COLUMN "password_reset_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "account_links_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "email_counts_id";
  DROP TABLE "account_links";
  DROP TABLE "email_counts";
  DROP TYPE "public"."enum_account_links_kind";`)
}
