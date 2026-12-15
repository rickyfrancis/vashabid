import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE INDEX "examples_list_order_idx" ON "examples" USING btree ("word_id","order","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);
  CREATE INDEX "_examples_v_list_order_idx" ON "_examples_v" USING btree ("version_word_id","version_order","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST,"parent_id") WHERE "_examples_v"."latest";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "examples_list_order_idx";
  DROP INDEX "_examples_v_list_order_idx";`)
}
