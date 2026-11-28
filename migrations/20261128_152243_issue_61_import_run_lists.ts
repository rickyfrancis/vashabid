import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  // A run's lists become one JSON value each: an array field writes all its
  // rows in one INSERT, which fails past Postgres's 65,535 bind parameters.
  // Stored runs keep their lists, copied over before the array tables go.
  await db.execute(sql`
   CREATE TYPE "public"."enum_import_runs_status" AS ENUM('succeeded', 'failed');
  ALTER TABLE "import_runs" ADD COLUMN "status" "enum_import_runs_status" DEFAULT 'succeeded' NOT NULL;
  ALTER TABLE "import_runs" ADD COLUMN "error" varchar;
  ALTER TABLE "import_runs" ADD COLUMN "subset" boolean DEFAULT false;
  ALTER TABLE "import_runs" ADD COLUMN "conflicts" jsonb DEFAULT '[]'::jsonb;
  ALTER TABLE "import_runs" ADD COLUMN "archived" jsonb DEFAULT '[]'::jsonb;
  ALTER TABLE "import_runs" ADD COLUMN "warnings" jsonb DEFAULT '[]'::jsonb;
  UPDATE "import_runs" SET "conflicts" = coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'title', c."title",
      'collection', c."collection"::text,
      'importKey', c."import_key",
      'conflict', c."conflict_id",
      'document', jsonb_build_object(
        'relationTo', CASE
          WHEN r."words_id" IS NOT NULL THEN 'words'
          WHEN r."batches_id" IS NOT NULL THEN 'batches'
          WHEN r."gender_rules_id" IS NOT NULL THEN 'gender-rules'
          WHEN r."grammar_topics_id" IS NOT NULL THEN 'grammar-topics'
          ELSE 'scenarios' END,
        'value', coalesce(r."words_id", r."batches_id", r."gender_rules_id", r."grammar_topics_id", r."scenarios_id"))
    ) ORDER BY c."_order")
    FROM "import_runs_conflicts" c
    LEFT JOIN "import_runs_rels" r
      ON r."parent_id" = c."_parent_id" AND r."path" = 'conflicts.' || (c."_order" - 1) || '.document'
    WHERE c."_parent_id" = "import_runs"."id"
  ), '[]'::jsonb);
  UPDATE "import_runs" SET "archived" = coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'title', a."title",
      'collection', a."collection"::text,
      'importKey', a."import_key",
      'edited', coalesce(a."edited", false),
      'document', jsonb_build_object(
        'relationTo', CASE
          WHEN r."words_id" IS NOT NULL THEN 'words'
          WHEN r."batches_id" IS NOT NULL THEN 'batches'
          WHEN r."gender_rules_id" IS NOT NULL THEN 'gender-rules'
          WHEN r."grammar_topics_id" IS NOT NULL THEN 'grammar-topics'
          ELSE 'scenarios' END,
        'value', coalesce(r."words_id", r."batches_id", r."gender_rules_id", r."grammar_topics_id", r."scenarios_id"))
    ) ORDER BY a."_order")
    FROM "import_runs_archived" a
    LEFT JOIN "import_runs_rels" r
      ON r."parent_id" = a."_parent_id" AND r."path" = 'archived.' || (a."_order" - 1) || '.document'
    WHERE a."_parent_id" = "import_runs"."id"
  ), '[]'::jsonb);
  UPDATE "import_runs" SET "warnings" = coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'kind', w."kind"::text,
      'title', w."title",
      'message', w."message",
      'document', jsonb_build_object(
        'relationTo', CASE
          WHEN r."words_id" IS NOT NULL THEN 'words'
          WHEN r."batches_id" IS NOT NULL THEN 'batches'
          WHEN r."gender_rules_id" IS NOT NULL THEN 'gender-rules'
          WHEN r."grammar_topics_id" IS NOT NULL THEN 'grammar-topics'
          ELSE 'scenarios' END,
        'value', coalesce(r."words_id", r."batches_id", r."gender_rules_id", r."grammar_topics_id", r."scenarios_id"))
    ) ORDER BY w."_order")
    FROM "import_runs_warnings" w
    LEFT JOIN "import_runs_rels" r
      ON r."parent_id" = w."_parent_id" AND r."path" = 'warnings.' || (w."_order" - 1) || '.document'
    WHERE w."_parent_id" = "import_runs"."id"
  ), '[]'::jsonb);
  DROP TABLE "import_runs_conflicts" CASCADE;
  DROP TABLE "import_runs_archived" CASCADE;
  DROP TABLE "import_runs_warnings" CASCADE;
  DROP TABLE "import_runs_rels" CASCADE;
  ALTER TABLE "words" ADD COLUMN "import_fingerprint_fields" jsonb;
  ALTER TABLE "_words_v" ADD COLUMN "version_import_fingerprint_fields" jsonb;
  ALTER TABLE "gender_rules" ADD COLUMN "import_fingerprint_fields" jsonb;
  ALTER TABLE "_gender_rules_v" ADD COLUMN "version_import_fingerprint_fields" jsonb;
  ALTER TABLE "batches" ADD COLUMN "import_fingerprint_fields" jsonb;
  ALTER TABLE "_batches_v" ADD COLUMN "version_import_fingerprint_fields" jsonb;
  ALTER TABLE "grammar_topics" ADD COLUMN "import_fingerprint_fields" jsonb;
  ALTER TABLE "_grammar_topics_v" ADD COLUMN "version_import_fingerprint_fields" jsonb;
  ALTER TABLE "cefr_milestones" ADD COLUMN "import_fingerprint_fields" jsonb;
  ALTER TABLE "_cefr_milestones_v" ADD COLUMN "version_import_fingerprint_fields" jsonb;
  CREATE INDEX "import_runs_status_idx" ON "import_runs" USING btree ("status");
  DROP TYPE "public"."enum_import_runs_conflicts_collection";
  DROP TYPE "public"."enum_import_runs_archived_collection";
  DROP TYPE "public"."enum_import_runs_warnings_kind";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_import_runs_conflicts_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics');
  CREATE TYPE "public"."enum_import_runs_archived_collection" AS ENUM('gender-rules', 'words', 'batches', 'grammar-topics');
  CREATE TYPE "public"."enum_import_runs_warnings_kind" AS ENUM('explanation', 'scenario-link');
  CREATE TABLE "import_runs_conflicts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"collection" "enum_import_runs_conflicts_collection" NOT NULL,
  	"import_key" varchar NOT NULL,
  	"conflict_id" integer NOT NULL
  );
  
  CREATE TABLE "import_runs_archived" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"collection" "enum_import_runs_archived_collection" NOT NULL,
  	"import_key" varchar NOT NULL,
  	"edited" boolean DEFAULT false
  );
  
  CREATE TABLE "import_runs_warnings" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kind" "enum_import_runs_warnings_kind" NOT NULL,
  	"title" varchar NOT NULL,
  	"message" varchar NOT NULL
  );
  
  CREATE TABLE "import_runs_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"gender_rules_id" integer,
  	"words_id" integer,
  	"batches_id" integer,
  	"grammar_topics_id" integer,
  	"scenarios_id" integer
  );
  
  DROP INDEX "import_runs_status_idx";
  ALTER TABLE "import_runs_conflicts" ADD CONSTRAINT "import_runs_conflicts_conflict_id_import_conflicts_id_fk" FOREIGN KEY ("conflict_id") REFERENCES "public"."import_conflicts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "import_runs_conflicts" ADD CONSTRAINT "import_runs_conflicts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_archived" ADD CONSTRAINT "import_runs_archived_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_warnings" ADD CONSTRAINT "import_runs_warnings_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."import_runs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_gender_rules_fk" FOREIGN KEY ("gender_rules_id") REFERENCES "public"."gender_rules"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_words_fk" FOREIGN KEY ("words_id") REFERENCES "public"."words"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_batches_fk" FOREIGN KEY ("batches_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_grammar_topics_fk" FOREIGN KEY ("grammar_topics_id") REFERENCES "public"."grammar_topics"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "import_runs_rels" ADD CONSTRAINT "import_runs_rels_scenarios_fk" FOREIGN KEY ("scenarios_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "import_runs_conflicts_order_idx" ON "import_runs_conflicts" USING btree ("_order");
  CREATE INDEX "import_runs_conflicts_parent_id_idx" ON "import_runs_conflicts" USING btree ("_parent_id");
  CREATE INDEX "import_runs_conflicts_conflict_idx" ON "import_runs_conflicts" USING btree ("conflict_id");
  CREATE INDEX "import_runs_archived_order_idx" ON "import_runs_archived" USING btree ("_order");
  CREATE INDEX "import_runs_archived_parent_id_idx" ON "import_runs_archived" USING btree ("_parent_id");
  CREATE INDEX "import_runs_warnings_order_idx" ON "import_runs_warnings" USING btree ("_order");
  CREATE INDEX "import_runs_warnings_parent_id_idx" ON "import_runs_warnings" USING btree ("_parent_id");
  CREATE INDEX "import_runs_rels_order_idx" ON "import_runs_rels" USING btree ("order");
  CREATE INDEX "import_runs_rels_parent_idx" ON "import_runs_rels" USING btree ("parent_id");
  CREATE INDEX "import_runs_rels_path_idx" ON "import_runs_rels" USING btree ("path");
  CREATE INDEX "import_runs_rels_gender_rules_id_idx" ON "import_runs_rels" USING btree ("gender_rules_id");
  CREATE INDEX "import_runs_rels_words_id_idx" ON "import_runs_rels" USING btree ("words_id");
  CREATE INDEX "import_runs_rels_batches_id_idx" ON "import_runs_rels" USING btree ("batches_id");
  CREATE INDEX "import_runs_rels_grammar_topics_id_idx" ON "import_runs_rels" USING btree ("grammar_topics_id");
  CREATE INDEX "import_runs_rels_scenarios_id_idx" ON "import_runs_rels" USING btree ("scenarios_id");
  -- The JSON lists go back into array rows (and their document links) first.
  INSERT INTO "import_runs_conflicts" ("_order", "_parent_id", "id", "title", "collection", "import_key", "conflict_id")
    SELECT e.ordinality, ir."id", md5(ir."id" || '-conflicts-' || e.ordinality), e.value->>'title',
      (e.value->>'collection')::"enum_import_runs_conflicts_collection", e.value->>'importKey', (e.value->>'conflict')::integer
    FROM "import_runs" ir, jsonb_array_elements(coalesce(ir."conflicts", '[]'::jsonb)) WITH ORDINALITY e
    WHERE e.value->>'conflict' IS NOT NULL;
  INSERT INTO "import_runs_archived" ("_order", "_parent_id", "id", "title", "collection", "import_key", "edited")
    SELECT e.ordinality, ir."id", md5(ir."id" || '-archived-' || e.ordinality), e.value->>'title',
      (e.value->>'collection')::"enum_import_runs_archived_collection", e.value->>'importKey', coalesce((e.value->>'edited')::boolean, false)
    FROM "import_runs" ir, jsonb_array_elements(coalesce(ir."archived", '[]'::jsonb)) WITH ORDINALITY e;
  INSERT INTO "import_runs_warnings" ("_order", "_parent_id", "id", "kind", "title", "message")
    SELECT e.ordinality, ir."id", md5(ir."id" || '-warnings-' || e.ordinality),
      (e.value->>'kind')::"enum_import_runs_warnings_kind", e.value->>'title', e.value->>'message'
    FROM "import_runs" ir, jsonb_array_elements(coalesce(ir."warnings", '[]'::jsonb)) WITH ORDINALITY e;
  INSERT INTO "import_runs_rels" ("order", "parent_id", "path", "words_id", "batches_id", "gender_rules_id", "grammar_topics_id", "scenarios_id")
    SELECT NULL, ir."id", list.name || '.' || (e.ordinality - 1) || '.document',
      CASE WHEN e.value->'document'->>'relationTo' = 'words' THEN (e.value->'document'->>'value')::integer END,
      CASE WHEN e.value->'document'->>'relationTo' = 'batches' THEN (e.value->'document'->>'value')::integer END,
      CASE WHEN e.value->'document'->>'relationTo' = 'gender-rules' THEN (e.value->'document'->>'value')::integer END,
      CASE WHEN e.value->'document'->>'relationTo' = 'grammar-topics' THEN (e.value->'document'->>'value')::integer END,
      CASE WHEN e.value->'document'->>'relationTo' = 'scenarios' THEN (e.value->'document'->>'value')::integer END
    FROM "import_runs" ir
    CROSS JOIN LATERAL (VALUES ('conflicts', ir."conflicts"), ('archived', ir."archived"), ('warnings', ir."warnings")) AS list(name, entries)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(list.entries, '[]'::jsonb)) WITH ORDINALITY e
    WHERE EXISTS (
      SELECT 1 FROM "words" x WHERE e.value->'document'->>'relationTo' = 'words' AND x."id" = (e.value->'document'->>'value')::integer
      UNION ALL SELECT 1 FROM "batches" x WHERE e.value->'document'->>'relationTo' = 'batches' AND x."id" = (e.value->'document'->>'value')::integer
      UNION ALL SELECT 1 FROM "gender_rules" x WHERE e.value->'document'->>'relationTo' = 'gender-rules' AND x."id" = (e.value->'document'->>'value')::integer
      UNION ALL SELECT 1 FROM "grammar_topics" x WHERE e.value->'document'->>'relationTo' = 'grammar-topics' AND x."id" = (e.value->'document'->>'value')::integer
      UNION ALL SELECT 1 FROM "scenarios" x WHERE e.value->'document'->>'relationTo' = 'scenarios' AND x."id" = (e.value->'document'->>'value')::integer
    );
  ALTER TABLE "words" DROP COLUMN "import_fingerprint_fields";
  ALTER TABLE "_words_v" DROP COLUMN "version_import_fingerprint_fields";
  ALTER TABLE "gender_rules" DROP COLUMN "import_fingerprint_fields";
  ALTER TABLE "_gender_rules_v" DROP COLUMN "version_import_fingerprint_fields";
  ALTER TABLE "batches" DROP COLUMN "import_fingerprint_fields";
  ALTER TABLE "_batches_v" DROP COLUMN "version_import_fingerprint_fields";
  ALTER TABLE "grammar_topics" DROP COLUMN "import_fingerprint_fields";
  ALTER TABLE "_grammar_topics_v" DROP COLUMN "version_import_fingerprint_fields";
  ALTER TABLE "import_runs" DROP COLUMN "status";
  ALTER TABLE "import_runs" DROP COLUMN "error";
  ALTER TABLE "import_runs" DROP COLUMN "subset";
  ALTER TABLE "import_runs" DROP COLUMN "conflicts";
  ALTER TABLE "import_runs" DROP COLUMN "archived";
  ALTER TABLE "import_runs" DROP COLUMN "warnings";
  ALTER TABLE "cefr_milestones" DROP COLUMN "import_fingerprint_fields";
  ALTER TABLE "_cefr_milestones_v" DROP COLUMN "version_import_fingerprint_fields";
  DROP TYPE "public"."enum_import_runs_status";`)
}
