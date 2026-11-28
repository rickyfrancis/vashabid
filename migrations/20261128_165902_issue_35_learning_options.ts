import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "learner_profiles" ADD COLUMN "learning_options_batch_path" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "learning_options_comprehensible_input" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "learning_options_grammar_path" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "learning_options_coverage_tracking" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "learning_options_hide_vulgar_and_offensive_words" boolean DEFAULT false;
  ALTER TABLE "learner_profiles" ADD COLUMN "starting_batch" numeric DEFAULT 1;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "learner_profiles" DROP COLUMN "learning_options_batch_path";
  ALTER TABLE "learner_profiles" DROP COLUMN "learning_options_comprehensible_input";
  ALTER TABLE "learner_profiles" DROP COLUMN "learning_options_grammar_path";
  ALTER TABLE "learner_profiles" DROP COLUMN "learning_options_coverage_tracking";
  ALTER TABLE "learner_profiles" DROP COLUMN "learning_options_hide_vulgar_and_offensive_words";
  ALTER TABLE "learner_profiles" DROP COLUMN "starting_batch";`)
}
