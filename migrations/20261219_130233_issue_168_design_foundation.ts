import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_theme" AS ENUM('coded', 'quiet', 'quiet-blue', 'native');
  CREATE TYPE "public"."enum_users_color_mode" AS ENUM('system', 'light', 'dark');
  CREATE TYPE "public"."enum_users_text_size" AS ENUM('small', 'normal', 'large', 'larger');
  CREATE TABLE "design_preview" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"frame" boolean DEFAULT false,
  	"exam" boolean DEFAULT false,
  	"players" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "users" ADD COLUMN "theme" "enum_users_theme";
  ALTER TABLE "users" ADD COLUMN "color_mode" "enum_users_color_mode";
  ALTER TABLE "users" ADD COLUMN "text_size" "enum_users_text_size";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "design_preview" CASCADE;
  ALTER TABLE "users" DROP COLUMN "theme";
  ALTER TABLE "users" DROP COLUMN "color_mode";
  ALTER TABLE "users" DROP COLUMN "text_size";
  DROP TYPE "public"."enum_users_theme";
  DROP TYPE "public"."enum_users_color_mode";
  DROP TYPE "public"."enum_users_text_size";`)
}
