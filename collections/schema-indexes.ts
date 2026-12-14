import type { PostgresAdapterArgs } from '@payloadcms/db-postgres'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { index, uniqueIndex } from '@payloadcms/db-postgres/drizzle/pg-core'

type SchemaHook = NonNullable<PostgresAdapterArgs['afterSchemaInit']>[number]

/**
 * Indexes Payload's collection config cannot declare (#88), added to the
 * Drizzle schema, so push and the migrations both carry them:
 *
 * - **Review cards' uniques**, partial: one card per learner, word and card
 *   type for the cards about a word, and one per learner and word pair for
 *   collocation cards (a word has a collocation card for each of its pairs).
 *   Making the cards (`PayloadReviewCards.addMany`) relies on them.
 * - **Examples' token links**, a GIN index (`jsonb_path_ops`): shared-sentence
 *   cards find the examples that contain a word (`token_links @> '[{"word": n}]'`)
 *   among the 133,000 examples of the full import.
 */
export const schemaIndexes: SchemaHook = ({ extendTable, schema }) => {
  extendTable({
    extraConfig: (table) => ({
      review_cards_word_card_unique: uniqueIndex('review_cards_word_card_unique')
        .on(table.learner, table.word, table.cardType)
        .where(sql`${table.cardType} <> 'collocation'`),
      review_cards_pair_unique: uniqueIndex('review_cards_pair_unique')
        .on(table.learner, table.word, table.partner)
        .where(sql`${table.cardType} = 'collocation'`),
    }),
    table: schema.tables.review_cards,
  })
  extendTable({
    extraConfig: (table) => ({
      examples_token_links_gin: index('examples_token_links_gin').using('gin', sql`${table.tokenLinks} jsonb_path_ops`),
    }),
    table: schema.tables.examples,
  })
  return schema
}
