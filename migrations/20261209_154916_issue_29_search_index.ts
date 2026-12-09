import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { refreshSearchIndex } from '../src/lib/worter-import/search-index'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "words_search_index_headwords" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar
  );
  
  CREATE TABLE "words_search_index_forms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar
  );
  
  CREATE TABLE "words_search_index_meanings" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar
  );
  
  CREATE TABLE "_words_v_version_search_index_headwords" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_search_index_forms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_words_v_version_search_index_meanings" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "words_search_index_headwords" ADD CONSTRAINT "words_search_index_headwords_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_search_index_forms" ADD CONSTRAINT "words_search_index_forms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "words_search_index_meanings" ADD CONSTRAINT "words_search_index_meanings_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_search_index_headwords" ADD CONSTRAINT "_words_v_version_search_index_headwords_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_search_index_forms" ADD CONSTRAINT "_words_v_version_search_index_forms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_words_v_version_search_index_meanings" ADD CONSTRAINT "_words_v_version_search_index_meanings_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_words_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "words_search_index_headwords_order_idx" ON "words_search_index_headwords" USING btree ("_order");
  CREATE INDEX "words_search_index_headwords_parent_id_idx" ON "words_search_index_headwords" USING btree ("_parent_id");
  CREATE INDEX "words_search_index_headwords_key_idx" ON "words_search_index_headwords" USING btree ("key");
  CREATE INDEX "words_search_index_forms_order_idx" ON "words_search_index_forms" USING btree ("_order");
  CREATE INDEX "words_search_index_forms_parent_id_idx" ON "words_search_index_forms" USING btree ("_parent_id");
  CREATE INDEX "words_search_index_forms_key_idx" ON "words_search_index_forms" USING btree ("key");
  CREATE INDEX "words_search_index_meanings_order_idx" ON "words_search_index_meanings" USING btree ("_order");
  CREATE INDEX "words_search_index_meanings_parent_id_idx" ON "words_search_index_meanings" USING btree ("_parent_id");
  CREATE INDEX "words_search_index_meanings_key_idx" ON "words_search_index_meanings" USING btree ("key");
  CREATE INDEX "_words_v_version_search_index_headwords_order_idx" ON "_words_v_version_search_index_headwords" USING btree ("_order");
  CREATE INDEX "_words_v_version_search_index_headwords_parent_id_idx" ON "_words_v_version_search_index_headwords" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_search_index_headwords_key_idx" ON "_words_v_version_search_index_headwords" USING btree ("key");
  CREATE INDEX "_words_v_version_search_index_forms_order_idx" ON "_words_v_version_search_index_forms" USING btree ("_order");
  CREATE INDEX "_words_v_version_search_index_forms_parent_id_idx" ON "_words_v_version_search_index_forms" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_search_index_forms_key_idx" ON "_words_v_version_search_index_forms" USING btree ("key");
  CREATE INDEX "_words_v_version_search_index_meanings_order_idx" ON "_words_v_version_search_index_meanings" USING btree ("_order");
  CREATE INDEX "_words_v_version_search_index_meanings_parent_id_idx" ON "_words_v_version_search_index_meanings" USING btree ("_parent_id");
  CREATE INDEX "_words_v_version_search_index_meanings_key_idx" ON "_words_v_version_search_index_meanings" USING btree ("key");`)

  // The index is derived: fill it for every word already stored, so search
  // finds them before the next Wörter import.
  // Before #24's migration adds `forms_seen`: the refresh mustn't select it.
  await refreshSearchIndex(payload, req, { formsSeen: false })
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "words_search_index_headwords" CASCADE;
  DROP TABLE "words_search_index_forms" CASCADE;
  DROP TABLE "words_search_index_meanings" CASCADE;
  DROP TABLE "_words_v_version_search_index_headwords" CASCADE;
  DROP TABLE "_words_v_version_search_index_forms" CASCADE;
  DROP TABLE "_words_v_version_search_index_meanings" CASCADE;`)
}
