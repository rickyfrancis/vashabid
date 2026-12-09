import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 37 migration: review cards and the review log', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_37_review_cards.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the cards, one per learner, word and card type, and the log, one entry per review, keeping stored data', () => {
    expect(up).toContain('CREATE TABLE "review_cards"')
    expect(up).toContain('CREATE TABLE "review_logs"')
    expect(up).toContain(
      'CREATE UNIQUE INDEX "learner_word_cardType_idx" ON "review_cards" USING btree ("learner_id","word_id","card_type")',
    )
    expect(up).toContain('CREATE UNIQUE INDEX "card_reviewNumber_idx" ON "review_logs" USING btree ("card_id","review_number")')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the links to both tables go before the tables, and the log before the cards it points at', () => {
    const dropLogs = down.indexOf('DROP TABLE "review_logs" CASCADE')
    const dropCards = down.indexOf('DROP TABLE "review_cards" CASCADE')

    expect(dropLogs).toBeGreaterThan(-1)
    expect(dropLogs).toBeLessThan(dropCards)
    for (const table of ['review_cards', 'review_logs']) {
      const constraint = down.indexOf(`DROP CONSTRAINT "payload_locked_documents_rels_${table}_fk"`)
      expect(constraint).toBeGreaterThan(-1)
      expect(constraint).toBeLessThan(dropLogs)
      expect(down.indexOf(`DROP INDEX "payload_locked_documents_rels_${table}_id_idx"`)).toBeLessThan(dropLogs)
    }
  })
})
