import type { PostgresAdapterArgs } from '@payloadcms/db-postgres'
import { sql, type SQLWrapper } from '@payloadcms/db-postgres/drizzle'
import { check, index, uniqueIndex } from '@payloadcms/db-postgres/drizzle/pg-core'

import { wordCardTypes } from '../src/features/learning/review-types'

type SchemaHook = NonNullable<PostgresAdapterArgs['afterSchemaInit']>[number]

/**
 * Indexes and checks Payload's collection config cannot declare (#88), added to the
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
 * - **Pattern cards' unique** (#94): one per learner and pattern. They have no
 *   word, so none of the indexes above says anything about them (Postgres
 *   counts nulls as different).
 * - **Phrase and mistake cards' uniques** (#147): one per learner and exam
 *   phrase, one per learner and correction (its source). They have no word
 *   either, so the word and pair indexes say nothing about them.
 * - **Question cards' unique** (#152): one per learner and catalogue question.
 * - **Exactly one subject**, a check: a pattern card has its pattern and noun,
 *   a phrase card its phrase, a question card its question, a mistake card its correction's source, passage
 *   and better version, every other card its word, and none of them anything
 *   else. A review log entry the same. Their columns are nullable, so this is also what a word's
 *   `NOT NULL` was before: a word that cards or answers name can't be deleted.
 *   The card type is compared as text, which a check may do (an index
 *   predicate may not), so the migration that adds the type can make it.
 * - **An adjective exactly where its ending is asked** (#95), a check of its
 *   own on both tables: a pattern that starts with `adjective:` has its
 *   adjective, nothing else has one. Apart from the check above, so that a
 *   migration only adds it and a schema push finds it new.
 * - **Examples' token links**, a GIN index (`jsonb_path_ops`): shared-sentence
 *   cards find the examples that contain a word (`token_links @> '[{"word": n}]'`)
 *   among the 133,000 examples of the full import.
 * - **Reading sentences' token links** (#228), the same index: a word page
 *   finds the reading sentences that contain its word among 15,000.
 * - **Examples in the order of their list** (#115), the default sort of the
 *   collection with what `withPagesReadByID` adds to it, for the examples and
 *   for their latest versions (the admin's list): a late page takes its ids
 *   from the index alone instead of sorting every example. The versions'
 *   index ends with the document, which that read takes too. `nullsFirst` as in
 *   Postgres' own `DESC`, which Drizzle's `desc()` is not.
 * - **Bangla status** (#43) on the latest versions of the four collections the
 *   import fills by the thousand: words, examples, reading sentences and
 *   phrases. The admin's lists read those versions, and filter them by it. The
 *   other collections with Bangla hold too few documents for an index to help,
 *   and no list reads a status from a main table.
 */
const sqlList = (types: readonly string[]) => `(${types.map((type) => `'${type}'`).join(', ')})`

/** `IN (…)` of the word card types, as SQL text. */
const WORD_CARD_TYPES_SQL = sqlList(wordCardTypes)

/** The card types that are no form card, as SQL text. */
const NO_FORM_CARD_TYPES_SQL = sqlList([...wordCardTypes, 'collocation'])

const adjectiveWhereAsked = (table: Record<'adjective' | 'pattern', SQLWrapper>) =>
  sql`COALESCE(starts_with(${table.pattern}, 'adjective:'), false) = (${table.adjective} IS NOT NULL)`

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
      review_cards_pattern_unique: uniqueIndex('review_cards_pattern_unique')
        .on(table.learner, table.pattern)
        .where(sql`${table.pattern} IS NOT NULL`),
      review_cards_phrase_unique: uniqueIndex('review_cards_phrase_unique')
        .on(table.learner, table.phrase)
        .where(sql`${table.phrase} IS NOT NULL`),
      review_cards_mistake_unique: uniqueIndex('review_cards_mistake_unique')
        .on(table.learner, table.mistake_source)
        .where(sql`${table.mistake_source} IS NOT NULL`),
      review_cards_question_unique: uniqueIndex('review_cards_question_unique')
        .on(table.learner, table.question)
        .where(sql`${table.question} IS NOT NULL`),
      review_cards_subject_check: check(
        'review_cards_subject_check',
        sql`CASE ${table.cardType}::text
          WHEN 'pattern' THEN num_nonnulls(${table.pattern}, ${table.noun}) = 2 AND num_nonnulls(${table.word}, ${table.phrase}, ${table.mistake_source}, ${table.question}) = 0
          WHEN 'phrase' THEN ${table.phrase} IS NOT NULL AND num_nonnulls(${table.word}, ${table.pattern}, ${table.noun}, ${table.mistake_source}, ${table.question}) = 0
          WHEN 'mistake' THEN num_nonnulls(${table.mistake_source}, ${table.mistake_passage}, ${table.mistake_better}) = 3
            AND num_nonnulls(${table.word}, ${table.pattern}, ${table.noun}, ${table.phrase}, ${table.question}) = 0
          WHEN 'question' THEN ${table.question} IS NOT NULL AND num_nonnulls(${table.word}, ${table.pattern}, ${table.noun}, ${table.phrase}, ${table.mistake_source}) = 0
          ELSE ${table.word} IS NOT NULL AND num_nonnulls(${table.pattern}, ${table.noun}, ${table.phrase}, ${table.mistake_source}, ${table.question}) = 0 END`,
      ),
      review_cards_adjective_check: check('review_cards_adjective_check', adjectiveWhereAsked(table)),
    }),
    table: schema.tables.review_cards,
  })
  extendTable({
    extraConfig: (table) => ({
      review_logs_subject_check: check(
        'review_logs_subject_check',
        sql`num_nonnulls(${table.word}, ${table.pattern}, ${table.phrase}, ${table.mistake}, ${table.question}) = 1 AND (${table.pattern} IS NULL) = (${table.noun} IS NULL)`,
      ),
      review_logs_adjective_check: check('review_logs_adjective_check', adjectiveWhereAsked(table)),
    }),
    table: schema.tables.review_logs,
  })
  extendTable({
    extraConfig: (table) => ({
      examples_token_links_gin: index('examples_token_links_gin').using('gin', sql`${table.tokenLinks} jsonb_path_ops`),
      examples_list_order_idx: index('examples_list_order_idx').on(
        table.word,
        table.order,
        table.createdAt.desc().nullsFirst(),
        table.id.desc().nullsFirst(),
      ),
    }),
    table: schema.tables.examples,
  })
  extendTable({
    extraConfig: (table) => ({
      reading_pool_token_links_gin: index('reading_pool_token_links_gin').using(
        'gin',
        sql`${table.tokenLinks} jsonb_path_ops`,
      ),
    }),
    table: schema.tables.reading_pool,
  })
  extendTable({
    extraConfig: (table) => ({
      _examples_v_list_order_idx: index('_examples_v_list_order_idx')
        .on(
          table.version_word,
          table.version_order,
          table.createdAt.desc().nullsFirst(),
          table.id.desc().nullsFirst(),
          table.parent,
        )
        .where(sql`${table.latest}`),
      _examples_v_bangla_status_idx: index('_examples_v_bangla_status_idx')
        .on(table.version_review_banglaStatus)
        .where(sql`${table.latest}`),
    }),
    table: schema.tables._examples_v,
  })
  extendTable({
    extraConfig: (table) => ({
      _reading_pool_v_bangla_status_idx: index('_reading_pool_v_bangla_status_idx')
        .on(table.version_review_banglaStatus)
        .where(sql`${table.latest}`),
    }),
    table: schema.tables._reading_pool_v,
  })
  extendTable({
    extraConfig: (table) => ({
      _phrases_v_bangla_status_idx: index('_phrases_v_bangla_status_idx')
        .on(table.version_review_banglaStatus)
        .where(sql`${table.latest}`),
    }),
    table: schema.tables._phrases_v,
  })
  extendTable({
    extraConfig: (table) => ({
      _words_v_bangla_status_idx: index('_words_v_bangla_status_idx')
        .on(table.version_review_banglaStatus)
        .where(sql`${table.latest}`),
    }),
    table: schema.tables._words_v,
  })
  return schema
}
