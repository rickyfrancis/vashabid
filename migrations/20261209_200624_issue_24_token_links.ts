import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { refreshSearchIndex } from '../src/lib/worter-import/search-index'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "words" ADD COLUMN "forms_seen" jsonb;
  ALTER TABLE "_words_v" ADD COLUMN "version_forms_seen" jsonb;
  ALTER TABLE "examples" ADD COLUMN "token_links" jsonb;
  ALTER TABLE "_examples_v" ADD COLUMN "version_token_links" jsonb;`)

  // The search index's forms now hold what the token linker reads (declined
  // comparatives, separable joins, forms seen): refill it for every word
  // already stored, so an editor's save links like the import before the
  // next Wörter import. Examples get their token links from that import.
  await refreshSearchIndex(payload, req)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "words" DROP COLUMN "forms_seen";
  ALTER TABLE "_words_v" DROP COLUMN "version_forms_seen";
  ALTER TABLE "examples" DROP COLUMN "token_links";
  ALTER TABLE "_examples_v" DROP COLUMN "version_token_links";`)
}
