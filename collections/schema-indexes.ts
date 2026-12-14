import type { PostgresAdapterArgs } from '@payloadcms/db-postgres'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { index, uniqueIndex } from '@payloadcms/db-postgres/drizzle/pg-core'

import type { WordCardType } from '../src/features/learning/review-types'

type SchemaHook = NonNullable<PostgresAdapterArgs['afterSchemaInit']>[number]

/**
 * Indexes Payload's collection config cannot declare (#88), added to the
 * Drizzle schema, so push and the migrations both carry them:
 *
 * - **Review cards' uniques**, partial: one card per learner, word and card
 *   type for the cards about a word, and one per learner and word pair for
 *   collocation cards (a word has a collocation card for each of its pairs).
 *   Making the cards (`PayloadReviewCards.addMany`) relies on them, its
 *   `ON CONFLICT … WHERE` written exactly as these predicates
 *   (Postgres refuses an `ON CONFLICT` no index matches; the real-Postgres
 *   cards test makes sure). The predicates name the word card types, not
 *   `collocation`: the migration adding that enum value creates them in the
 *   same transaction, where Postgres refuses to use a new enum value (and a
 *   cast to text is not immutable, so no index predicate). A new word card
 *   type must be added here, and the index migrated.
 * - **Examples' token links**, a GIN index (`jsonb_path_ops`): shared-sentence
 *   cards find the examples that contain a word (`token_links @> '[{"word": n}]'`)
 *   among the 133,000 examples of the full import.
 */
/** The card types about one word, as the partial unique indexes' predicates list them. */
const wordCardTypes = ['meaning', 'gender-and-plural', 'principal-parts'] as const satisfies readonly WordCardType[]

/** `IN (…)` of the word card types, as SQL text. */
const WORD_CARD_TYPES_SQL = `(${wordCardTypes.map((type) => `'${type}'`).join(', ')})`

export const schemaIndexes: SchemaHook = ({ extendTable, schema }) => {
  extendTable({
    extraConfig: (table) => ({
      review_cards_word_card_unique: uniqueIndex('review_cards_word_card_unique')
        .on(table.learner, table.word, table.cardType)
        .where(sql`${table.cardType} IN ${sql.raw(WORD_CARD_TYPES_SQL)}`),
      review_cards_pair_unique: uniqueIndex('review_cards_pair_unique')
        .on(table.learner, table.word, table.partner)
        .where(sql`${table.cardType} NOT IN ${sql.raw(WORD_CARD_TYPES_SQL)}`),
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
