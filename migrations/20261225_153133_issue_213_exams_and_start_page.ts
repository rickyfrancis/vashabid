import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Exams are granted one by one (#213). Whoever had the `exam` feature gets both exams there are, and the value goes.
 * Every account starts on the regular home, also those that landed on the exam area before: that default is
 * deliberate, with no exception per account. The exam profile's "start with the exam area" column goes: nothing reads it.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_exams" AS ENUM('dtz-b1', 'lid');
  CREATE TYPE "public"."enum_users_start_page" AS ENUM('home', 'dtz-b1', 'lid');
  CREATE TABLE "users_exams" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_users_exams",
  	"id" serial PRIMARY KEY NOT NULL
  );
  ALTER TABLE "users" ADD COLUMN "start_page" "enum_users_start_page" DEFAULT 'home' NOT NULL;
  ALTER TABLE "users_exams" ADD CONSTRAINT "users_exams_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_exams_order_idx" ON "users_exams" USING btree ("order");
  CREATE INDEX "users_exams_parent_idx" ON "users_exams" USING btree ("parent_id");

  INSERT INTO "users_exams" ("order", "parent_id", "value")
  SELECT "granted"."order", "had"."parent_id", "granted"."value"::"public"."enum_users_exams"
  FROM (SELECT DISTINCT "parent_id" FROM "users_features" WHERE "value" = 'exam') AS "had"
  CROSS JOIN (VALUES (1, 'dtz-b1'), (2, 'lid')) AS "granted"("order", "value");
  DELETE FROM "users_features" WHERE "value" = 'exam';

  ALTER TABLE "users_features" ALTER COLUMN "value" SET DATA TYPE text;
  DROP TYPE "public"."enum_users_features";
  CREATE TYPE "public"."enum_users_features" AS ENUM('ai');
  ALTER TABLE "users_features" ALTER COLUMN "value" SET DATA TYPE "public"."enum_users_features" USING "value"::"public"."enum_users_features";
  ALTER TABLE "exam_profiles" DROP COLUMN "focus";`)
}

/** Whoever has any exam gets the `exam` feature back; which exams they had, their start page
 * and the old column's choices are lost. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  // The type is made anew: a value added to an enum can not be used in the transaction that adds it.
  await db.execute(sql`
   ALTER TABLE "users_features" ALTER COLUMN "value" SET DATA TYPE text;
  DROP TYPE "public"."enum_users_features";
  CREATE TYPE "public"."enum_users_features" AS ENUM('exam', 'ai');
  ALTER TABLE "users_features" ALTER COLUMN "value" SET DATA TYPE "public"."enum_users_features" USING "value"::"public"."enum_users_features";

  INSERT INTO "users_features" ("order", "parent_id", "value")
  SELECT COALESCE((SELECT MAX("order") FROM "users_features" WHERE "parent_id" = "had"."parent_id"), 0) + 1, "had"."parent_id", 'exam'
  FROM (SELECT DISTINCT "parent_id" FROM "users_exams") AS "had";

  DROP TABLE "users_exams" CASCADE;
  ALTER TABLE "exam_profiles" ADD COLUMN "focus" boolean DEFAULT true;
  ALTER TABLE "users" DROP COLUMN "start_page";
  DROP TYPE "public"."enum_users_exams";
  DROP TYPE "public"."enum_users_start_page";`)
}
