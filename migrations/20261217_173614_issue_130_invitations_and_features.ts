import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_features" AS ENUM('exam', 'ai');
  CREATE TYPE "public"."enum_account_links_delivery" AS ENUM('sent', 'refused');
  ALTER TYPE "public"."enum_account_links_kind" ADD VALUE 'invitation';
  CREATE TABLE "users_features" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_users_features",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  ALTER TABLE "account_links" ADD COLUMN "delivery" "enum_account_links_delivery";
  ALTER TABLE "users_features" ADD CONSTRAINT "users_features_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_features_order_idx" ON "users_features" USING btree ("order");
  CREATE INDEX "users_features_parent_idx" ON "users_features" USING btree ("parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "users_features" CASCADE;
  -- The kind is gone below: an invitation that is still open can't stay.
  DELETE FROM "account_links" WHERE "kind" = 'invitation';
  ALTER TABLE "account_links" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_account_links_kind";
  CREATE TYPE "public"."enum_account_links_kind" AS ENUM('reset-password', 'confirm-address');
  ALTER TABLE "account_links" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_account_links_kind" USING "kind"::"public"."enum_account_links_kind";
  ALTER TABLE "account_links" DROP COLUMN "delivery";
  DROP TYPE "public"."enum_users_features";
  DROP TYPE "public"."enum_account_links_delivery";`)
}
