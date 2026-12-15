import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_memory_hooks_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__memory_hooks_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "learner_hooks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"learner_id" integer NOT NULL,
  	"word_id" integer NOT NULL,
  	"keyword" varchar NOT NULL,
  	"scene" varchar,
  	"keep_editors_image" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "memory_hooks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"word_id" integer,
  	"english_keyword" varchar,
  	"english_scene" varchar,
  	"bangla_keyword" varchar,
  	"bangla_scene" varchar,
  	"image_id" integer,
  	"review_english_reviewed" boolean DEFAULT false,
  	"review_bangla_reviewed" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_memory_hooks_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "_memory_hooks_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_word_id" integer,
  	"version_english_keyword" varchar,
  	"version_english_scene" varchar,
  	"version_bangla_keyword" varchar,
  	"version_bangla_scene" varchar,
  	"version_image_id" integer,
  	"version_review_english_reviewed" boolean DEFAULT false,
  	"version_review_bangla_reviewed" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__memory_hooks_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "gender_images" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"masculine_image_id" integer,
  	"masculine_english" varchar DEFAULT 'A masculine word explodes: picture the thing bursting apart in flames and sparks.' NOT NULL,
  	"masculine_bangla" varchar DEFAULT 'পুংলিঙ্গ শব্দ বিস্ফোরিত হয়: কল্পনা করুন, জিনিসটি আগুনের ফুলকি ছড়িয়ে ফেটে যাচ্ছে।' NOT NULL,
  	"feminine_image_id" integer,
  	"feminine_english" varchar DEFAULT 'A feminine word freezes: picture the thing stuck fast inside a block of ice.' NOT NULL,
  	"feminine_bangla" varchar DEFAULT 'স্ত্রীলিঙ্গ শব্দ জমে যায়: কল্পনা করুন, জিনিসটি বরফের খণ্ডের ভেতরে জমে আছে।' NOT NULL,
  	"neuter_image_id" integer,
  	"neuter_english" varchar DEFAULT 'A neuter word shatters: picture the thing breaking to pieces like glass.' NOT NULL,
  	"neuter_bangla" varchar DEFAULT 'ক্লীবলিঙ্গ শব্দ চুরমার হয়: কল্পনা করুন, জিনিসটি কাচের মতো ভেঙে টুকরো টুকরো হচ্ছে।' NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_gender_images_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_masculine_image_id" integer,
  	"version_masculine_english" varchar DEFAULT 'A masculine word explodes: picture the thing bursting apart in flames and sparks.' NOT NULL,
  	"version_masculine_bangla" varchar DEFAULT 'পুংলিঙ্গ শব্দ বিস্ফোরিত হয়: কল্পনা করুন, জিনিসটি আগুনের ফুলকি ছড়িয়ে ফেটে যাচ্ছে।' NOT NULL,
  	"version_feminine_image_id" integer,
  	"version_feminine_english" varchar DEFAULT 'A feminine word freezes: picture the thing stuck fast inside a block of ice.' NOT NULL,
  	"version_feminine_bangla" varchar DEFAULT 'স্ত্রীলিঙ্গ শব্দ জমে যায়: কল্পনা করুন, জিনিসটি বরফের খণ্ডের ভেতরে জমে আছে।' NOT NULL,
  	"version_neuter_image_id" integer,
  	"version_neuter_english" varchar DEFAULT 'A neuter word shatters: picture the thing breaking to pieces like glass.' NOT NULL,
  	"version_neuter_bangla" varchar DEFAULT 'ক্লীবলিঙ্গ শব্দ চুরমার হয়: কল্পনা করুন, জিনিসটি কাচের মতো ভেঙে টুকরো টুকরো হচ্ছে।' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "learner_profiles" ADD COLUMN "gender_images" boolean DEFAULT true;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "learner_hooks_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "memory_hooks_id" integer;
  ALTER TABLE "learner_hooks" ADD CONSTRAINT "learner_hooks_learner_id_users_id_fk" FOREIGN KEY ("learner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "learner_hooks" ADD CONSTRAINT "learner_hooks_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "memory_hooks" ADD CONSTRAINT "memory_hooks_word_id_words_id_fk" FOREIGN KEY ("word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "memory_hooks" ADD CONSTRAINT "memory_hooks_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_memory_hooks_v" ADD CONSTRAINT "_memory_hooks_v_parent_id_memory_hooks_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."memory_hooks"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_memory_hooks_v" ADD CONSTRAINT "_memory_hooks_v_version_word_id_words_id_fk" FOREIGN KEY ("version_word_id") REFERENCES "public"."words"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_memory_hooks_v" ADD CONSTRAINT "_memory_hooks_v_version_image_id_media_id_fk" FOREIGN KEY ("version_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "gender_images" ADD CONSTRAINT "gender_images_masculine_image_id_media_id_fk" FOREIGN KEY ("masculine_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "gender_images" ADD CONSTRAINT "gender_images_feminine_image_id_media_id_fk" FOREIGN KEY ("feminine_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "gender_images" ADD CONSTRAINT "gender_images_neuter_image_id_media_id_fk" FOREIGN KEY ("neuter_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_gender_images_v" ADD CONSTRAINT "_gender_images_v_version_masculine_image_id_media_id_fk" FOREIGN KEY ("version_masculine_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_gender_images_v" ADD CONSTRAINT "_gender_images_v_version_feminine_image_id_media_id_fk" FOREIGN KEY ("version_feminine_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_gender_images_v" ADD CONSTRAINT "_gender_images_v_version_neuter_image_id_media_id_fk" FOREIGN KEY ("version_neuter_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "learner_hooks_learner_idx" ON "learner_hooks" USING btree ("learner_id");
  CREATE INDEX "learner_hooks_word_idx" ON "learner_hooks" USING btree ("word_id");
  CREATE INDEX "learner_hooks_updated_at_idx" ON "learner_hooks" USING btree ("updated_at");
  CREATE INDEX "learner_hooks_created_at_idx" ON "learner_hooks" USING btree ("created_at");
  CREATE UNIQUE INDEX "learner_word_1_idx" ON "learner_hooks" USING btree ("learner_id","word_id");
  CREATE UNIQUE INDEX "memory_hooks_word_idx" ON "memory_hooks" USING btree ("word_id");
  CREATE INDEX "memory_hooks_image_idx" ON "memory_hooks" USING btree ("image_id");
  CREATE INDEX "memory_hooks_updated_at_idx" ON "memory_hooks" USING btree ("updated_at");
  CREATE INDEX "memory_hooks_created_at_idx" ON "memory_hooks" USING btree ("created_at");
  CREATE INDEX "memory_hooks__status_idx" ON "memory_hooks" USING btree ("_status");
  CREATE INDEX "_memory_hooks_v_parent_idx" ON "_memory_hooks_v" USING btree ("parent_id");
  CREATE INDEX "_memory_hooks_v_version_version_word_idx" ON "_memory_hooks_v" USING btree ("version_word_id");
  CREATE INDEX "_memory_hooks_v_version_version_image_idx" ON "_memory_hooks_v" USING btree ("version_image_id");
  CREATE INDEX "_memory_hooks_v_version_version_updated_at_idx" ON "_memory_hooks_v" USING btree ("version_updated_at");
  CREATE INDEX "_memory_hooks_v_version_version_created_at_idx" ON "_memory_hooks_v" USING btree ("version_created_at");
  CREATE INDEX "_memory_hooks_v_version_version__status_idx" ON "_memory_hooks_v" USING btree ("version__status");
  CREATE INDEX "_memory_hooks_v_created_at_idx" ON "_memory_hooks_v" USING btree ("created_at");
  CREATE INDEX "_memory_hooks_v_updated_at_idx" ON "_memory_hooks_v" USING btree ("updated_at");
  CREATE INDEX "_memory_hooks_v_latest_idx" ON "_memory_hooks_v" USING btree ("latest");
  CREATE INDEX "gender_images_masculine_masculine_image_idx" ON "gender_images" USING btree ("masculine_image_id");
  CREATE INDEX "gender_images_feminine_feminine_image_idx" ON "gender_images" USING btree ("feminine_image_id");
  CREATE INDEX "gender_images_neuter_neuter_image_idx" ON "gender_images" USING btree ("neuter_image_id");
  CREATE INDEX "_gender_images_v_version_masculine_version_masculine_ima_idx" ON "_gender_images_v" USING btree ("version_masculine_image_id");
  CREATE INDEX "_gender_images_v_version_feminine_version_feminine_image_idx" ON "_gender_images_v" USING btree ("version_feminine_image_id");
  CREATE INDEX "_gender_images_v_version_neuter_version_neuter_image_idx" ON "_gender_images_v" USING btree ("version_neuter_image_id");
  CREATE INDEX "_gender_images_v_created_at_idx" ON "_gender_images_v" USING btree ("created_at");
  CREATE INDEX "_gender_images_v_updated_at_idx" ON "_gender_images_v" USING btree ("updated_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_learner_hooks_fk" FOREIGN KEY ("learner_hooks_id") REFERENCES "public"."learner_hooks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_memory_hooks_fk" FOREIGN KEY ("memory_hooks_id") REFERENCES "public"."memory_hooks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_learner_hooks_id_idx" ON "payload_locked_documents_rels" USING btree ("learner_hooks_id");
  CREATE INDEX "payload_locked_documents_rels_memory_hooks_id_idx" ON "payload_locked_documents_rels" USING btree ("memory_hooks_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // The links to the new tables go first: dropping the tables would take the constraints along.
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_learner_hooks_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_memory_hooks_fk";
  DROP INDEX "payload_locked_documents_rels_learner_hooks_id_idx";
  DROP INDEX "payload_locked_documents_rels_memory_hooks_id_idx";
  ALTER TABLE "learner_hooks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "memory_hooks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_memory_hooks_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "gender_images" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_gender_images_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "learner_hooks" CASCADE;
  DROP TABLE "memory_hooks" CASCADE;
  DROP TABLE "_memory_hooks_v" CASCADE;
  DROP TABLE "gender_images" CASCADE;
  DROP TABLE "_gender_images_v" CASCADE;
  ALTER TABLE "learner_profiles" DROP COLUMN "gender_images";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "learner_hooks_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "memory_hooks_id";
  DROP TYPE "public"."enum_memory_hooks_status";
  DROP TYPE "public"."enum__memory_hooks_v_version_status";`)
}
