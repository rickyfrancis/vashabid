import { DatabaseSync } from 'node:sqlite'

import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import type { ImportedGlobal } from './imported-global'

/**
 * One CEFR milestone: the batch at which a CEFR level is reached, with
 * Wörter's measured figures behind it (how many words are rated at the level
 * or below, how many of them the words up to the batch hold, and that share).
 */
export interface PreparedCefrMilestone {
  batch: number
  cefrLevel: CefrLevel
  learntWords: number
  ratedWords: number
  /** learntWords / ratedWords, as Wörter measures it (0–1). */
  share: number
}

/**
 * The CEFR milestones global as the Wörter import writes it. A global is one
 * document, so the re-import rules treat it as one imported document with a
 * fixed import key and a fingerprint over all its milestones.
 */
export interface PreparedCefrMilestones {
  importKey: typeof CEFR_MILESTONES_IMPORT_KEY
  milestones: PreparedCefrMilestone[]
}

export const CEFR_MILESTONES_IMPORT_KEY = 'cefr-milestones'

interface CefrBatchRow {
  batch: number
  cefr: string
  learnt_words: number
  rated_words: number
  share: number
}

function toCefrLevel(value: string): CefrLevel {
  if (!(cefrLevels as readonly string[]).includes(value)) {
    throw new Error(`Unknown CEFR level "${value}" in Wörter's cefr_batches`)
  }
  return value as CefrLevel
}

/**
 * prepare: Wörter's `cefr_batches` → the CEFR milestones, in level order.
 * Every milestone, also for a subset (the seed fixture): the milestones are
 * one document.
 */
export function prepareCefrMilestones(databasePath: string): PreparedCefrMilestones {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare('SELECT cefr, batch, rated_words, learnt_words, share FROM cefr_batches')
      .all() as unknown as CefrBatchRow[]
    const milestones = rows
      .map((row) => ({
        batch: row.batch,
        cefrLevel: toCefrLevel(row.cefr),
        learntWords: row.learnt_words,
        ratedWords: row.rated_words,
        share: row.share,
      }))
      .sort((a, b) => cefrLevels.indexOf(a.cefrLevel) - cefrLevels.indexOf(b.cefrLevel))
    return { importKey: CEFR_MILESTONES_IMPORT_KEY, milestones }
  } finally {
    database.close()
  }
}

function milestoneValues(row: Record<string, unknown>) {
  return {
    batch: row.batch ?? null,
    cefrLevel: row.cefrLevel ?? null,
    learntWords: row.learntWords ?? null,
    ratedWords: row.ratedWords ?? null,
    share: row.share ?? null,
  }
}

/** The CEFR milestones take part in re-imports as one imported document. */
export const importedCefrMilestones: ImportedGlobal<PreparedCefrMilestones> = {
  data: (doc) => ({ milestones: doc.milestones.map((row) => ({ ...row })) }),
  // Stored fingerprints from before #61 cover the milestones as of #27.
  fieldsBeforeRecording: [['milestones']],
  global: 'cefr-milestones',
  title: 'CEFR milestones',
  importedValues: (source) => ({
    milestones: ((source.milestones as Record<string, unknown>[] | null | undefined) ?? []).map(
      milestoneValues,
    ),
  }),
}
