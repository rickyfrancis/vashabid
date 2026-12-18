import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { rewriteFingerprintsWithoutGrammar } from '../src/lib/payload/migrations/example-grammar-fingerprints'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "examples_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"grammar_topics_id" integer
  );
  
  CREATE TABLE "_examples_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"grammar_topics_id" integer
  );
  
  ALTER TABLE "examples" ADD COLUMN "grammar_topic_id" integer;
  ALTER TABLE "examples" ADD COLUMN "scores_all_words_max_batch" numeric;
  ALTER TABLE "_examples_v" ADD COLUMN "version_grammar_topic_id" integer;
  ALTER TABLE "_examples_v" ADD COLUMN "version_scores_all_words_max_batch" numeric;
  ALTER TABLE "examples_rels" ADD CONSTRAINT "examples_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."examples"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "examples_rels" ADD CONSTRAINT "examples_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_examples_v_rels" ADD CONSTRAINT "_examples_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_examples_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_examples_v_rels" ADD CONSTRAINT "_examples_v_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "examples_rels_order_idx" ON "examples_rels" USING btree ("order");
  CREATE INDEX "examples_rels_parent_idx" ON "examples_rels" USING btree ("parent_id");
  CREATE INDEX "examples_rels_path_idx" ON "examples_rels" USING btree ("path");
  CREATE INDEX "examples_rels_grammar_topics_id_idx" ON "examples_rels" USING btree ("grammar_topics_id");
  CREATE INDEX "_examples_v_rels_order_idx" ON "_examples_v_rels" USING btree ("order");
  CREATE INDEX "_examples_v_rels_parent_idx" ON "_examples_v_rels" USING btree ("parent_id");
  CREATE INDEX "_examples_v_rels_path_idx" ON "_examples_v_rels" USING btree ("path");
  CREATE INDEX "_examples_v_rels_grammar_topics_id_idx" ON "_examples_v_rels" USING btree ("grammar_topics_id");
  ALTER TABLE "examples" ADD CONSTRAINT "examples_grammar_topic_id_grammar_topics_id_fk" FOREIGN KEY ("grammar_topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_examples_v" ADD CONSTRAINT "_examples_v_version_grammar_topic_id_grammar_topics_id_fk" FOREIGN KEY ("version_grammar_topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "examples_grammar_topic_idx" ON "examples" USING btree ("grammar_topic_id");
  CREATE INDEX "_examples_v_version_version_grammar_topic_idx" ON "_examples_v" USING btree ("version_grammar_topic_id");`)
}

/**
 * Not with today's code (#162): `rewriteFingerprintsWithoutGrammar` reads the examples through Payload, with today's
 * collections, and so asks for columns that later migrations added and their rollbacks have dropped by now. To go back
 * before this migration, restore a backup taken before it, or run this rollback from the commit that added it.
 */
export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // The grammar fields go, so an unedited word example's fingerprint is
  // rewritten over #23's fields first: #23's code finds it unedited, and
  // migrating up again updates it with the grammar topics in it.
  const rewritten = await rewriteFingerprintsWithoutGrammar({ db, payload, req })
  payload.logger.info(`Rewrote ${rewritten} example fingerprints without the grammar fields`)
  // Grammar examples (#31) have no word, which the examples collection
  // requires before this migration: they and their versions go first (their
  // links to import conflicts and locks cascade; versions only lose their
  // parent, so they are deleted by hand).
  await db.execute(sql`
   DELETE FROM "_examples_v" WHERE "version_grammar_topic_id" IS NOT NULL
    OR "parent_id" IN (SELECT "id" FROM "examples" WHERE "grammar_topic_id" IS NOT NULL);
  DELETE FROM "examples" WHERE "grammar_topic_id" IS NOT NULL;
  ALTER TABLE "examples_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_examples_v_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "examples_rels" CASCADE;
  DROP TABLE "_examples_v_rels" CASCADE;
  ALTER TABLE "examples" DROP CONSTRAINT "examples_grammar_topic_id_grammar_topics_id_fk";
  
  ALTER TABLE "_examples_v" DROP CONSTRAINT "_examples_v_version_grammar_topic_id_grammar_topics_id_fk";
  
  DROP INDEX "examples_grammar_topic_idx";
  DROP INDEX "_examples_v_version_version_grammar_topic_idx";
  ALTER TABLE "examples" DROP COLUMN "grammar_topic_id";
  ALTER TABLE "examples" DROP COLUMN "scores_all_words_max_batch";
  ALTER TABLE "_examples_v" DROP COLUMN "version_grammar_topic_id";
  ALTER TABLE "_examples_v" DROP COLUMN "version_scores_all_words_max_batch";`)
}
