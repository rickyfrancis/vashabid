import type { PostgresAdapterArgs } from '@payloadcms/db-postgres'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { index, uniqueIndex } from '@payloadcms/db-postgres/drizzle/pg-core'

import { wordCardTypes } from '../src/features/learning/review-types'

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
 *   cast to text is not immutable, so no index predicate).
 * - **Form cards' unique** (#93), partial for the same reason: one per
 *   learner, word and card type, for every type that is neither a word card
 *   nor a collocation card. It names those older types, so the migration that
 *   adds a form card type can create it. (The pair index covers form cards
 *   too, but without a partner, and Postgres counts nulls as different.)
 * - **Examples' token links**, a GIN index (`jsonb_path_ops`): shared-sentence
 *   cards find the examples that contain a word (`token_links @> '[{"word": n}]'`)
 *   among the 133,000 examples of the full import.
 */
const sqlList = (types: readonly string[]) => `(${types.map((type) => `'${type}'`).join(', ')})`

/** `IN (…)` of the word card types, as SQL text. */
const WORD_CARD_TYPES_SQL = sqlList(wordCardTypes)

/** The card types that are no form card, as SQL text. */
const NO_FORM_CARD_TYPES_SQL = sqlList([...wordCardTypes, 'collocation'])

export const schemaIndexes: SchemaHook = ({ extendTable, schema }) => {
  extendTable({
    extraConfig: (table) => ({
      review_cards_word_card_unique: uniqueIndex('review_cards_word_card_unique')
        .on(table.learner, table.word, table.cardType)
        .where(sql`${table.cardType} IN ${sql.raw(WORD_CARD_TYPES_SQL)}`),
      review_cards_pair_unique: uniqueIndex('review_cards_pair_unique')
        .on(table.learner, table.word, table.partner)
        .where(sql`${table.cardType} NOT IN ${sql.raw(WORD_CARD_TYPES_SQL)}`),
      review_cards_form_card_unique: uniqueIndex('review_cards_form_card_unique')
        .on(table.learner, table.word, table.cardType)
        .where(sql`${table.cardType} NOT IN ${sql.raw(NO_FORM_CARD_TYPES_SQL)}`),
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
