import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "_learner_errors_v_version_examples" DROP CONSTRAINT "_learner_errors_v_version_examples_topic_id_grammar_topics_id_fk";
  
  ALTER TABLE "users" ADD COLUMN "reset_password_requested_at" timestamp(3) with time zone;
  ALTER TABLE "_learner_errors_v_version_examples" ADD CONSTRAINT "_learner_errors_v_version_examples_topic_id_grammar_367cac10_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "_learner_errors_v_version_examples" DROP CONSTRAINT "_learner_errors_v_version_examples_topic_id_grammar_367cac10_fk";
  
  ALTER TABLE "_learner_errors_v_version_examples" ADD CONSTRAINT "_learner_errors_v_version_examples_topic_id_grammar_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."grammar_topics"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "users" DROP COLUMN "reset_password_requested_at";`)
}
