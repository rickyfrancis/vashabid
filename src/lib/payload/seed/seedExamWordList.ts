import type { Payload } from 'payload'

import { exampleListFile, readExamWordList } from '../../exam-word-list/list-file'
import { loadExampleList } from '../../exam-word-list/load'

/**
 * The small invented example of the exam word list, through its import. Not
 * where a real list was imported: that import has retired the example, and a
 * seed on every deploy must not bring it back among the real entries.
 */
export async function seedExamWordList(payload: Payload): Promise<{ created: number; skipped: boolean }> {
  const loaded = await loadExampleList(payload, readExamWordList(exampleListFile))
  return loaded ? { created: loaded.counts.created, skipped: false } : { created: 0, skipped: true }
}
